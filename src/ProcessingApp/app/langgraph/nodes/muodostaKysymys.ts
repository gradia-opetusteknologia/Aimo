/**
 * SPDX-License-Identifier: LGPL-3.0-or-later
 * Copyright (C) 2025-2026 Atostek Oy
 *
 * This file is part of Aimo.
 *
 * Aimo is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Lesser General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * Aimo is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with Aimo. If not, see
 * <https://www.gnu.org/licenses/>.
 */

import { randomUUID } from "node:crypto";
import { ilmanYtoLahteita } from "@ostu/models";
import { logger } from "@ostu/utils";
import outdent from "outdent";
import type { Lang } from "../../services/eperusteetService";
import { EperusteetService, pruneRakenneByOsaamisala } from "../../services/eperusteetService";
import { tallennaHistoria } from "../../services/interviewsService";
import { sanitizeUserInput } from "../../utils/inputSanitization";
import { piilotetutIdt, suodataPiilotetut } from "../historiaSuodatus";
import { runLLMWithRetry } from "../llm";
import { ROOLI_JA_TAVOITE_OHJAAJA } from "../prompts/common";
import type {
  AgentinTila,
  AgentinTilaState,
  KeskusteluMerkinta,
  KeskustelunTila,
} from "../schemas/agentinTila";

const AIHE_VALMIS = "AIHE_VALMIS";
const MAX_PAATASON_KYSYMYSTA_PER_AIHE = 10;

const stripHtmlToText = (input: string): string => sanitizeUserInput(input);

/** `getTutkintoDetails`-vastauksen osa, jota päätösviestin rajaus käsittelee. */
type TutkintoDetailsRakenteella = {
  rakenne?: { type: string; [k: string]: unknown } | null;
  [k: string]: unknown;
};

/**
 * Muodostaa haastattelun seuraavan assistentin viestin nykyisen tilan perusteella.
 *
 * Funktio hoitaa useita eri polkuja saman rajapinnan takaa:
 * - aiheen ensimmäisen kysymyksen muodostus
 * - analyysin pohjalta syntyvät jatkokysymykset
 * - aiheen päätösviestin tuottaminen
 * - lisätietovaiheen kuittaus ja aiheen loppuunsaattaminen
 * - virhetilanteiden tallennus sekä keskusteluhistorian persistointi
 *
 * Lisäksi funktio suodattaa piilotettavat viestit pois tallennuksesta ja käyttää
 * aiheen painotusta sekä aiempaa keskusteluhistoriaa ohjatakseen sitä, milloin
 * aihe katsotaan valmiiksi.
 *
 * @param state Nykyinen agenttitila, johon sisältyvät aiheet, historia, analyysi
 *              ja käyttäjäprofiilin haastatteluun sopiva konteksti
 * @returns Osittainen tilapäivitys, jossa on uusi assistentin viesti tai aiheen
 *          päättymiseen liittyvät tilamuutokset
 * @throws Heittää vain, jos haastattelun kieli puuttuu tilasta ennen käsittelyä
 */
export async function muodostaKysymys(state: AgentinTilaState) {
  const threadId = String(state.threadId || "").trim();
  logger.debug(`[${threadId}] Starting forming question`);

  const rawLang = state.kieli;
  const kieliPrompt = state.kieliPrompt;
  if (!rawLang || !kieliPrompt) {
    throw new Error(
      "AgentinTila.kieli/kieliPrompt puuttuu; aloitaHaastattelu ei ole asettanut kieltä.",
    );
  }
  const kieliLang = rawLang as Lang;

  const aiheet = state.aiheet;
  const nykyinenAiheIndeksi = state.nykyinenAiheIndeksi;

  if (nykyinenAiheIndeksi >= aiheet.length) {
    const lopetusMerkinta: KeskusteluMerkinta = {
      id: randomUUID(),
      date: new Date(),
      role: "assistant",
      aihe: "",
      viesti: "",
      status: "loppu",
    };
    const update: Partial<typeof AgentinTila.Update> = {
      nykyinenAiheIndeksi,
      keskusteluHistoria: [lopetusMerkinta],
      keskustelunTila: "loppu",
      rerunMuodostaKysymys: false,
      viimeisinAnalyysi: "",
      seuraavaKysymysTyyppi: null,
      followUpStreak: 0,
      kysymysKetjuPituus: 0,
      kayttajanKysymysKetjuPituus: 0,
    } satisfies Partial<typeof AgentinTila.Update>;

    try {
      const threadId = String(state.threadId || "").trim();
      if (threadId) {
        const existingHistory = state.keskusteluHistoria ?? [];
        const historyForPersist = suodataPiilotetut(
          [...existingHistory, lopetusMerkinta],
          state.hiddenMessageIds,
        );
        await tallennaHistoria(threadId, historyForPersist);
      }
    } catch (e) {
      logger.warn("muodostaKysymys: analytics/persist on end failed", e);
    }

    return update;
  }

  const nykyinenAihe = aiheet[nykyinenAiheIndeksi];
  const tutkinnonNimi = state.tutkinnonNimi;
  const tutkinnonYhteenveto = String(state.tutkinnonYhteenveto || "");
  // Lukupolku ajetaan profiilin tunnisteella; `tutkintoId` jää analytiikkaan.
  const profiiliIdStr = String(state.profiiliId ?? state.tutkintoId);
  // Jos opiskelija on valinnut osaamisalan, kerro siitä
  // LLM:lle jotta kysymysten sävy ja terminologia voidaan kohdentaa esim.
  // tarjoilijan tai kokin työtehtäviin. "Ei vielä valittu" -tilanteessa
  // kerrotaan valinnan puuttuminen ja tarjolla olevat alat, mutta
  // kysymyksiä ei kohdisteta yhteenkään niistä.
  const osaamisalaNimi = String(state.osaamisalaNimi || "");
  const osaamisalaTutkintonimike = String(state.osaamisalaTutkintonimike || "");
  const osaamisalaVaihtoehdot: string[] = Array.isArray(state.osaamisalaVaihtoehdot)
    ? (state.osaamisalaVaihtoehdot as string[])
    : [];
  const osaamisalaKonteksti = osaamisalaNimi
    ? osaamisalaTutkintonimike
      ? `\n        - Opiskelijan valitsema osaamisala: "${osaamisalaNimi}" (${osaamisalaTutkintonimike}). Kohdista kysymysten sävy ja terminologia tähän osaamisalaan ja tutkintonimikkeeseen.`
      : `\n        - Opiskelijan valitsema osaamisala: "${osaamisalaNimi}". Kohdista kysymysten sävy ja terminologia tähän osaamisalaan.`
    : osaamisalaVaihtoehdot.length > 0
      ? `\n        - Opiskelija ei ole vielä valinnut osaamisalaa. Tutkinnon osaamisalat ovat: ${osaamisalaVaihtoehdot.join(", ")}. Älä kohdista kysymyksiä yhteen osaamisalaan. Voit kysyä yleisesti, mikä suunta opiskelijaa kiinnostaa.`
      : "";
  // ePerusteiden yleiskuvaukset tutkinnon suorittaneen osaamisesta ja
  // työtehtävistä antavat kysymyksiin työelämän sanastoa. Kuvaukset koskevat
  // koko tutkintoa, joten ne eivät korvaa osaamisalakohtaista kontekstia.
  // Pituus rajataan, koska kehote muodostetaan uudelleen jokaisella vuorolla.
  const PERUSTE_KUVAUS_MERKKIRAJA = 1200;
  const lyhennaPerusteKuvaus = (teksti: string): string =>
    teksti.length > PERUSTE_KUVAUS_MERKKIRAJA
      ? `${teksti.slice(0, PERUSTE_KUVAUS_MERKKIRAJA).trimEnd()}…`
      : teksti;
  const tutkinnonSuorittaneenOsaaminen = lyhennaPerusteKuvaus(
    String(state.tutkinnonSuorittaneenOsaaminen || ""),
  );
  const tutkinnonTyotehtavat = lyhennaPerusteKuvaus(String(state.tutkinnonTyotehtavat || ""));
  const onPerusteKuvauksia = Boolean(tutkinnonSuorittaneenOsaaminen || tutkinnonTyotehtavat);
  const tutkinnonKuvausKonteksti = onPerusteKuvauksia
    ? [
        tutkinnonSuorittaneenOsaaminen
          ? `\n    - ePerusteiden kuvaus siitä, mitä tutkinnon suorittanut osaa (koskee koko tutkintoa): ${tutkinnonSuorittaneenOsaaminen}`
          : "",
        tutkinnonTyotehtavat
          ? `\n    - ePerusteiden kuvaus työtehtävistä, joissa tutkinnon suorittanut voi toimia: ${tutkinnonTyotehtavat}`
          : "",
        // Kuvaukset kertovat usein myös muiden osaamisalojen työtehtävistä
        // (esim. ravintola-alalla sekä tarjoilijan että kokin tehtävät), joten
        // valitun osaamisalan etusija on kerrottava eksplisiittisesti.
        osaamisalaNimi
          ? `\n    - Käytä kuvauksia vain työelämän sanaston ja konkreettisten esimerkkien lähteenä. Osaamisala "${osaamisalaNimi}" on ensisijainen: kuvaukset koskevat koko tutkintoa ja voivat kertoa myös muiden osaamisalojen työtehtävistä, joten poimi niistä vain tähän osaamisalaan sopivat kohdat ja ohita muut. Älä luettele kuvauksia opiskelijalle äläkä oleta, että hän osaa niissä kuvatut asiat.`
          : "\n    - Käytä kuvauksia työelämän sanaston ja konkreettisten esimerkkien lähteenä. Kuvaukset koskevat koko tutkintoa, joten älä kohdista kysymyksiä niissä mainittuun yksittäiseen osaamisalaan. Älä luettele kuvauksia opiskelijalle äläkä oleta, että hän osaa niissä kuvatut asiat.",
      ].join("")
    : "";
  const paatasonKysymyslaskuri = Number(state.paatasonKysymyslaskuri || 0) || 0;
  const kysymysAiheita = Array.isArray(nykyinenAihe?.kysymysAiheita)
    ? nykyinenAihe.kysymysAiheita
    : [];
  const painotus = Number(nykyinenAihe?.painotus);
  const painotusStr = Number.isFinite(painotus) ? (Math.round(painotus * 10) / 10).toFixed(1) : "";

  // Hylätyt viestit (hiddenMessageIds) suodatetaan pois LLM:lle annetusta
  // historiasta: botti ei näe hylättyä sisältöä (esim. terveystietoja) seuraavaa
  // kysymystä muodostaessaan.
  const hiddenIds = piilotetutIdt(state.hiddenMessageIds);
  const kokoKeskusteluHistoriaCleaned = suodataPiilotetut(state.keskusteluHistoria, hiddenIds).map(
    ({ id, date, status, viesti, ...rest }) => ({
      ...rest,
      viesti: stripHtmlToText(String(viesti ?? "")),
    }),
  );

  const nykyinenKeskustelunTila = String(state.keskustelunTila || "uusi_aihe");
  const keskustelunTila: KeskustelunTila = state.keskusteluHistoria.some(
    (e) => e.aihe === nykyinenAihe.nimi,
  )
    ? "jatka"
    : "uusi_aihe";

  const isFollowUp = state.seuraavaKysymysTyyppi === "follow_up";
  let kehote = "";

  // Haastattelussa ei kysytä ulkomaan opinnoista eikä YTO-sääntömoottorin
  // lähdedatasta (`ytoLahteet`), joten molemmat karsitaan kehotteesta.
  const opiskelijaHaastatteluaVarten = (() => {
    const p = state.opiskelijaProfiili;
    if (!p) return null;
    try {
      const clone = JSON.parse(JSON.stringify(ilmanYtoLahteita(p)));
      if (clone && typeof clone === "object" && "opinnotUlkomailla" in clone) {
        delete clone.opinnotUlkomailla;
      }
      return clone;
    } catch {
      const { opinnotUlkomailla: _omit, ...rest } = ilmanYtoLahteita(p) || {};
      return rest;
    }
  })();

  const luoPaatosUpdate = async (): Promise<Partial<typeof AgentinTila.Update>> => {
    let paatosteksti = "";
    try {
      let tutkintoDetails: TutkintoDetailsRakenteella | null = null;
      try {
        const details: unknown = await EperusteetService.getTutkintoDetails(
          profiiliIdStr,
          kieliLang,
        );
        tutkintoDetails = details as TutkintoDetailsRakenteella | null;
        // Rajaa rakennepuu opiskelijan osaamisalavalinnan mukaan ennen kuin se
        // annetaan päätösviestin LLM:lle. Tällöin osaamisen tason arvio ja päätösviesti vertaavat
        // vain niihin ammattitaitovaatimuksiin, jotka kuuluvat opiskelijan
        // osaamisalan piiriin — muiden osaamisalojen pakolliset osat
        // eivät vaikuta. `osaamisalaKoodi == null` poistaa kaikki
        // osaamisalakohtaiset osat ("Ei vielä valittu") tai säilyttää koko
        // rakenteen, jos tutkinnolla ei ole osaamisaloja.
        if (tutkintoDetails?.rakenne) {
          const osaamisalaKoodiForPrune =
            (state.osaamisalaKoodi as string | null | undefined) ?? null;
          tutkintoDetails = {
            ...tutkintoDetails,
            rakenne: pruneRakenneByOsaamisala(tutkintoDetails.rakenne, osaamisalaKoodiForPrune),
          };
        }
      } catch (e) {
        logger.info(
          "muodostaKysymys: EperusteetService.getTutkintoDetails failed:",
          (e as Error)?.message,
        );
      }

      const kehotePaatos = outdent`
        ROOLI JA TEHTÄVÄ:
        - ${ROOLI_JA_TAVOITE_OHJAAJA}
        - Kirjoita yksi viesti VAIN kielellä "${kieliPrompt}", äläkä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty, jossa:
          1) Ilmoitat selkeästi, että aihe <b>${nykyinenAihe.nimi}</b> on valmis (käytä aiheen nimen ympärillä <b>-tageja).
          2) Kirjoitat 1–4 virkkeen ytimekkään tiivistelmän ja arvion osaamisen tasosta suhteessa tutkintoon "${tutkinnonNimi}". Pyri vertaamaan havaittua osaamista tutkinnon osien ammattitaitovaatimuksiin; älä tee yli-tulkintoja tai päättele puuttuvaa tietoa.
          3) Pyydät käyttäjää lisäämään halutessaan lyhyen täydennyksen TAI kuittaamaan, ettei lisättävää ole, muotoillen pyynnön niin, että käyttäjä vastaa aina jollakin tekstillä.
          4) Jos arvio koskee harrastuksia, huomioi VAIN harrastukset, joissa on pitkäaikaista ja vakavaa/merkittävää panostusta; ohita lyhytaikaiset tai satunnaiset. Älä mainitse arkisia asioita (kuten lasten hoito tai peruskuntoilu) harrastuksina, jos käyttäjä toi ne esiin vain selityksenä harrastusten puutteelle.
          5) Jos opiskelijan viimeisessä viestissä on selvä kysymys sinulle (esimerkiksi "oliko tämä vastaus riittävä?", "mitä minun kannattaisi kertoa seuraavaksi?") tai lyhyt kommentti, josta ilmenee epävarmuus vastauksen riittävyydestä, vastaa tähän YHDELLÄ hyvin lyhyellä ja kannustavalla virkkeellä viestin alussa ennen tiivistelmää. Vahvista tarvittaessa, että vastaus riittää kyseiseen kysymykseen, tai anna lyhyt ohje siitä, mihin suuntaan vastausta voisi vielä täydentää.

        VIESTIN MUOTOILU:
        - Kirjoita viesti HTML-muodossa.
        - Sallitut HTML-muotoilut:
          - kappaleet: käytä <p>...</p>-tageja jokaiselle kappaleelle (älä käytä pelkkiä <br>-tageja kappaleiden välissä).
          - bullet-listat: käytä <ul><li>...</li></ul> esimerkiksi keskeisten havaintojen listaamiseen.
          - lihavointi: käytä <b>...</b> tai <strong>...</strong> tärkeimpien ilmausten korostamiseen.
        - ÄLÄ käytä mitään muita HTML-tageja (esimerkiksi <h1>, <span>, <div>, <script>, <style>, <a>, <img> tai taulukoita).
        - ÄLÄ lisää tageihin mitään tyylejä tai attribuutteja (esimerkiksi onclick, style, class, id, href, src jne.).
        - Älä lisää <html>, <head> tai <body> -tageja, vaan palauta pelkkä sisällön HTML-katkelma.

        KONTEKSTI
        - Aiheen kuvaus: ${nykyinenAihe.kuvaus}
        - Tutkinnon yhteenveto (ohjaava teksti): ${tutkinnonYhteenveto}${osaamisalaKonteksti}
        - Tutkinnon tarkemmat tiedot (JSON):
          ${JSON.stringify(tutkintoDetails)}${
            onPerusteKuvauksia
              ? '\n        - JSONin kentät "suorittaneenOsaaminen" ja "tyotehtavatJoissaVoiToimia" ovat perusteen yleiskuvauksia koko tutkinnosta ja voivat kertoa myös muiden osaamisalojen työtehtävistä. Arvio osaamisen tasosta perustuu tutkinnon osien ammattitaitovaatimuksiin ja opiskelijan osaamisalaan, ei näihin yleiskuvauksiin.'
              : ""
          }
        - Koko haastattelun keskustelun historia (JSON, kaikki aiheet):
          ${JSON.stringify(kokoKeskusteluHistoriaCleaned)}
        - Viimeisin vastausanalyysi (JSON tai teksti):
          ${JSON.stringify(state.viimeisinAnalyysi || "")}
        - Viimeisin intentti (esim. "kayttajan_viesti_hylatty" tai "kayttajan_kysymys_botille"):
          ${JSON.stringify(state.viimeisinIntentti || "")}

        PALAUTA
        - VAIN käyttäjälle lähetettävä HTML-viesti, ilman otsikkotageja tai koodiaitoja.
      `;
      const res = await runLLMWithRetry({
        prompt: kehotePaatos,
        timeoutMs: 10_000,
        responseType: "html",
        model: "chat",
        tag: "muodostaKysymys_paatos",
      });
      paatosteksti = typeof res === "string" ? res : "";
    } catch (e) {
      logger.error(`VIRHE: Aiheen päätösviestin luonti epäonnistui: ${(e as Error).message}`);
      paatosteksti =
        kieliLang === "sv"
          ? `Ämnet ${nykyinenAihe.nimi} är klart.`
          : kieliLang === "en"
            ? `The topic ${nykyinenAihe.nimi} is complete.`
            : `Aihe ${nykyinenAihe.nimi} on valmis.`;
    }

    const uusiMerkinta: KeskusteluMerkinta = {
      id: randomUUID(),
      date: new Date(),
      role: "assistant",
      aihe: nykyinenAihe.nimi,
      viesti: paatosteksti,
      status: "jatka",
    };

    return {
      nykyinenAiheIndeksi,
      keskusteluHistoria: [uusiMerkinta],

      keskustelunTila: "lisatieto",
      rerunMuodostaKysymys: false,
      seuraavaKysymysTyyppi: null,
      followUpStreak: 0,
      kysymysKetjuPituus: 0,
      kayttajanKysymysKetjuPituus: 0,
    } satisfies Partial<typeof AgentinTila.Update>;
  };

  if (nykyinenKeskustelunTila === "lisatieto") {
    const aiheenNimi = nykyinenAihe?.nimi || "";
    const viimeisinKayttajanViestiAiheessa = [...state.keskusteluHistoria]
      .filter((m) => !hiddenIds.has(String(m.id)))
      .reverse()
      .find((m) => m.role === "user" && (aiheenNimi ? m.aihe === aiheenNimi : true));

    const viimeisinIntentti = String(state.viimeisinIntentti || "")
      .trim()
      .toLowerCase();
    const viimeisinAnalyysi = String(state.viimeisinAnalyysi || "");
    const lisatietoTeksti = viimeisinKayttajanViestiAiheessa
      ? stripHtmlToText(String(viimeisinKayttajanViestiAiheessa.viesti ?? ""))
      : "";

    let palauteHtml = "";
    try {
      const kehoteLisatieto = outdent`
        ROOLI JA TEHTÄVÄ:
        - ${ROOLI_JA_TAVOITE_OHJAAJA}
        - Olet jo päättänyt aiheen <b>${nykyinenAihe.nimi}</b> ja antanut yhteenvedon.
        - Käyttäjä lähetti vielä lyhyen lisäviestin samaan aiheeseen (täydennys).

        TAVOITE:
        - Kirjoita YKSI erittäin lyhyt kappale VAIN kielellä "${kieliPrompt}" (1–3 virkettä), äläkä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty, jossa:
          1) Kiität käyttäjää lisäviestistä TAI vahvistuksesta JA
          2) Kuvaat hyvin lyhyesti VAIN sen, mitä uutta lisäviesti toi esiin suhteessa tutkintoon "${tutkinnonNimi}" JA aiheen "${nykyinenAihe.nimi}" ydinosaamiseen,
          3) Jos lisäviesti ei käytännössä tuo mitään uutta (esim. viesti on "ei lisättävää", "riittää", "ok" tms.), palauta ainoastaan hyvin lyhyt kiitos, esimerkiksi: "Kiitos vahvistuksesta." ÄLÄ lisää mitään muuta sisältöä äläkä mainitse siirtymisestä seuraavaan aiheeseen tai osaamisen arvioinnista,
          4) Jos viimeisin intentti on "kayttajan_viesti_hylatty", kerrot ystävällisesti ja YLEISELLÄ tasolla VAIN kielellä "${kieliPrompt}", ettei lisäviestiä voida käyttää osaamisen arvioinnissa (esim. koska se sisältää liian yksityisiä/arkaluonteisia tietoja tai ei liity osaamiseen), ja ohjaat lyhyesti takaisin osaamista kuvaaviin asioihin. TÄRKEÄÄ: Tämä viesti PITÄÄ kirjoittaa kielellä "${kieliPrompt}", ei suomeksi.

        ERITYISOHJEET, JOS VIIMEISIN INTENTTI ON "kayttajan_viesti_hylatty":
        - ÄLÄ toista käyttäjän lisäviestissä mahdollisesti olleita henkilötietoja, terveystietoja (mukaan lukien mielenterveyteen liittyvät tiedot kuten ADHD, psykoosi, masennus tai burnout, sekä raskauteen, päihdeongelmiin, diagnooseihin tai lääkityksiin liittyvät tiedot), seksuaalista suuntautumista, sukupuoli-identiteettiä, uskontoa, poliittista mielipidettä tai mahdollisia laittomia tekoja koskevia yksityiskohtia.
        - Selitä lyhyesti ja yleisellä tasolla, miksi viestiä ei voida käyttää (esim. "koska se sisältää arkaluonteisia henkilökohtaisia tietoja").
        - Pyydä ystävällisesti, että käyttäjä kuvaa osaamistaan ilman tällaisia tietoja (esim. konkreettisina tehtävinä, vastuualueina, työtehtävinä tai opinnoista kertovina esimerkkeinä).

        LISÄKSI:
        - Älä keksi uutta sisältöä, jota käyttäjä ei ole antanut; pysy käyttäjän kertomassa ja viimeisimmässä analyysissä.
        - ÄLÄ toista aiemmin annettua aiheen yhteenvetoa tai kuvaa koko osaamista uudelleen; keskity vain lisäviestin ytimeen tai sen puuttumiseen.
        - Voit viitata aiemmin annettuun aiheen päätösviestiin hyvin yleisesti (esim. "Aiemmassa yhteenvedossa totesimme, että..."), mutta älä toista sitä kokonaan äläkä kirjoita laajaa uutta yhteenvetoa.
        - Jos lisäviestissä ei ole osaamista kuvaavaa sisältöä, älä käytä sanoja "arviointi", "arvioinnissa" tai "osaamisen arviointi"; käytä vain neutraalia kiitos-ilmaisua.

        KONTEKSTI:
        - Viimeisin käyttäjän lisäviesti (puhdistettu tekstiksi):
          ${lisatietoTeksti || "(ei saatavilla)"}
        - Viimeisin vastausanalyysi (JSON tai teksti):
          ${JSON.stringify(viimeisinAnalyysi || "")}
        - Viimeisin intentti:
          ${JSON.stringify(viimeisinIntentti || "")}
        - Koko haastattelun keskustelun historia (JSON, kaikki aiheet, puhdistettu):
          ${JSON.stringify(kokoKeskusteluHistoriaCleaned)}

        PALAUTA
        - VAIN käyttäjälle lähetettävä HTML-viesti (täsmälleen yksi lyhyt kappale), ilman otsikkotageja tai koodiaitoja.
      `;

      const resLisatieto = await runLLMWithRetry({
        prompt: kehoteLisatieto,
        timeoutMs: 10_000,
        responseType: "html",
        model: "chat",
        tag: "muodostaKysymys_lisatieto",
      });
      palauteHtml = typeof resLisatieto === "string" ? resLisatieto : "";
    } catch (e) {
      logger.error(
        `VIRHE: Täydennysviestin palautteen luonti epäonnistui: ${(e as Error).message}`,
      );
      const lang = rawLang;
      if (viimeisinIntentti === "kayttajan_viesti_hylatty") {
        palauteHtml =
          lang === "sv"
            ? "Ditt meddelande kan inte användas för kompetensbedömningen eftersom det innehåller för privat eller känslig information. Skriv gärna ett nytt svar där du beskriver din kompetens utan sådan information."
            : lang === "en"
              ? "Your message cannot be used for the competence assessment because it contains overly private or sensitive information. Please write a new response describing your skills without such information."
              : "Viestiäsi ei voida käyttää osaamisen arvioinnissa, koska se sisältää liian yksityisiä tai arkaluonteisia tietoja. Kirjoitathan seuraavaksi vastauksen, jossa kuvaat osaamistasi ilman tällaisia tietoja.";
      } else {
        palauteHtml =
          lang === "sv"
            ? "Tack för bekräftelsen."
            : lang === "en"
              ? "Thank you for the confirmation."
              : "Kiitos vahvistuksesta.";
      }
    }

    const isLastTopic = nykyinenAiheIndeksi >= aiheet.length - 1;

    const uusiMerkinta: KeskusteluMerkinta = {
      id: randomUUID(),
      date: new Date(),
      role: "assistant",
      aihe: nykyinenAihe.nimi,
      viesti: palauteHtml,
      status: isLastTopic ? "loppu" : "jatka",
    };

    const updateLisatieto: Partial<typeof AgentinTila.Update> = {
      nykyinenAiheIndeksi: isLastTopic ? aiheet.length : nykyinenAiheIndeksi,
      keskusteluHistoria: [uusiMerkinta],
      keskustelunTila: isLastTopic ? "loppu" : "uusi_aihe",
      rerunMuodostaKysymys: false,
      seuraavaKysymysTyyppi: null,
      followUpStreak: 0,
      kysymysKetjuPituus: 0,
      kayttajanKysymysKetjuPituus: 0,
    };

    try {
      const threadId = String(state.threadId || "").trim();
      if (threadId) {
        const existingHistory = state.keskusteluHistoria ?? [];
        const hiddenIds2 = piilotetutIdt(state.hiddenMessageIds);
        if (viimeisinIntentti === "kayttajan_viesti_hylatty") {
          hiddenIds2.add(String(uusiMerkinta.id));
        }
        const historyForPersist = suodataPiilotetut([...existingHistory, uusiMerkinta], hiddenIds2);

        await tallennaHistoria(threadId, historyForPersist);
      }
    } catch (e) {
      logger.warn("muodostaKysymys: analytics/persist exchange for additional_info failed", e);
    }

    return updateLisatieto;
  }

  if (!isFollowUp && paatasonKysymyslaskuri >= MAX_PAATASON_KYSYMYSTA_PER_AIHE) {
    return await luoPaatosUpdate();
  }

  const viimeisinIntenttiStr = String(state.viimeisinIntentti || "")
    .trim()
    .toLowerCase();
  const entryStr = String(state.entry || "")
    .trim()
    .toLowerCase();
  if (viimeisinIntenttiStr === "seuraava_aihe" && entryStr === "vastaa") {
    return await luoPaatosUpdate();
  }

  const aiheKey = String(nykyinenAihe?.key || "").trim();
  const aiheenNakokulmaOhje =
    aiheKey === "opinnot"
      ? outdent`
      AIHEEN NÄKÖKULMA (Opinnot) — TÄRKEÄ, noudata ehdottomasti:
      - Tämän aiheen kysymykset PITÄÄ kohdistaa OPPIMISEEN: mitä opiskeltiin, millaista osaamista koulutus kehitti, mitä opittiin teoriassa ja käytännössä, mitkä olivat opintojen keskeiset sisällöt.
      - ÄLÄ kysy työtehtävistä, vastuista, rutiineista tai itsenäisestä työskentelystä — ne kuuluvat Työkokemus-aiheeseen.
      - Jos opintoihin sisältyi työssäoppimista tai harjoittelua, kysy VAIN oppimisen näkökulmasta (mitä opittiin, millaista osaamista kehittyi), ÄLÄ työsuorituksina.
      - Pyydä kuvaamaan opintojen sisältöjä, oppimismenetelmiä, kursseja, projektitöitä, harjoituksia, teoriaa ja käytännön harjoittelun oppimistavoitteita.
      - Konkretisointi: pyydä esimerkkejä siitä, mitä kurssilla/koulutuksessa tehtiin ja opittiin, millaisia projekteja tai tehtäviä suoritettiin, ja miten opittua sovellettiin opintojen aikana.`
      : aiheKey === "tyokokemus"
        ? outdent`
        AIHEEN NÄKÖKULMA (Työkokemus) — TÄRKEÄ, noudata ehdottomasti:
        - Tämän aiheen kysymykset PITÄÄ kohdistaa TYÖN TEKEMISEEN: konkreettiset työtehtävät, vastuut, itsenäisyys, rutiinit ja tulokset.
        - Pyydä kuvaus todellisesta työtilanteesta: missä olit, mitä teit, kuinka usein/milloin, mikä oli vastuusi ja mikä lopputulos.
        - Keskity välineisiin, menetelmiin, yhteistyöhön ja ammatilliseen toimintaan.
        - Jos jokin työtehtävä on jo käsitelty Opinnot-aiheessa työssäoppimisena, ÄLÄ kysy samoja asioita uudelleen; kysy sen sijaan eri näkökulmasta (esim. itsenäinen vastuu, asiakastyytyväisyys, rutiinit).`
        : aiheKey === "harrastukset"
          ? outdent`
          AIHEEN NÄKÖKULMA (Harrastukset) — TÄRKEÄ, noudata ehdottomasti:
          - Tämän aiheen kysymykset PITÄÄ kohdistaa HARRASTUKSIIN, vapaaehtoistyöhön ja vapaa-ajan toimintaan, jotka ovat kehittäneet osaamista.
          - Keskity itseohjautuvuuteen, pitkäjänteisyyteen, käytännön tekemiseen ja yhteisötaitoihin.
          - Pyydä kuvaamaan harrastuksen sisältöä, kestoa, säännöllisyyttä ja mitä osaamista se on kehittänyt.`
          : "";

  if (!isFollowUp) {
    const isFirstMessageForTopic = keskustelunTila === "uusi_aihe";
    const isFirstTopic = Number(nykyinenAiheIndeksi || 0) === 0;
    const introDirective = isFirstMessageForTopic
      ? isFirstTopic
        ? `Kirjoita viestin ensimmäiseen <p>-kappaleeseen yksi hyvin lyhyt johdantolause: "Aloitetaan haastattelu aiheesta <b>${nykyinenAihe.nimi}</b>!". Käännä johdantolause kielelle "${kieliPrompt}". Kirjoita TÄMÄ johdantolause omaan kappaleeseensa. Sen jälkeen aloita UUSI <p>-kappale, jossa on varsinainen kysymys.`
        : `Kirjoita viestin ensimmäiseen <p>-kappaleeseen yksi hyvin lyhyt johdantolause: "Siirrytään aiheeseen <b>${nykyinenAihe.nimi}</b>!". Käännä johdantolause kielelle "${kieliPrompt}". Kirjoita TÄMÄ johdantolause omaan kappaleeseensa. Sen jälkeen aloita UUSI <p>-kappale, jossa on varsinainen kysymys.`
      : `Älä lisää johdantolausetta. Aloita suoraan kysymyksellä (yhdessä ensimmäisessä <p>-kappaleessa).`;
    kehote = outdent`
    ROOLI JA TAVOITE:
    - ${ROOLI_JA_TAVOITE_OHJAAJA}
    - Kirjoita kysymys VAIN kielellä "${kieliPrompt}", äläkä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty.
    - Tavoite: tunnista ja konkretisoi opiskelijan aiempi osaaminen suhteessa tutkintoon "${tutkinnonNimi}". Älä kysy toiveista, kiinnostuksista tai uratavoitteista, ellei käyttäjä itse nosta niitä esiin. Tämä ei ole työhaastattelu eikä tietotesti.
    - Lisäksi tavoitteenasi on auttaa opiskelijaa tunnistamaan ja sanallistamaan itse hänen aikaisempaa osaamistaan. Tätä tavoitetta toteutat haastattelun ohessa antamasi palautteen kautta.

    ALOITUSTEKSTI:
    - ${introDirective}

    VIESTIN MUOTOILU:
    - Kirjoita viesti HTML-muodossa.
    - Sallitut HTML-muotoilut:
      - kappaleet: käytä <p>...</p>-tageja jokaiselle kappaleelle.
        - Jos tämä on aiheen ENSIMMÄINEN viesti, ensimmäinen <p>-kappale sisältää VAIN johdantolauseen (esim. "Aloitetaan haastattelu aiheesta <b>${nykyinenAihe.nimi}</b>!"), ja toinen <p>-kappale sisältää varsinaisen kysymyksen ja mahdolliset lyhyet ohjeet.
        - Muissa viesteissä ensimmäinen <p>-kappale sisältää suoraan varsinaisen kysymyksen; seuraavat kappaleet voivat sisältää tarkentavia ohjeita/havaintoja.
      - bullet-listat: käytä <ul><li>...</li></ul>, jos haluat antaa lyhyen vihjelistan siitä, mitä käyttäjän kannattaa kuvata vastauksessaan.
      - lihavointi: käytä <b>...</b> tai <strong>...</strong> tärkeimpien sanojen tai ilmausten korostamiseen.
    - ÄLÄ käytä mitään muita HTML-tageja (esimerkiksi <h1>, <span>, <div>, <script>, <style>, <a>, <img> tai taulukoita).
    - ÄLÄ lisää tageihin mitään tyylejä tai attribuutteja (esimerkiksi onclick, style, class, id, href, src jne.).
    - Älä lisää <html>, <head> tai <body> -tageja, vaan palauta pelkkä sisällön HTML-katkelma.
    - Huolehdi, että varsinainen kysymys on selkeästi luettavissa tekstistä (esimerkiksi ensimmäisessä <p>-kappaleessa).

    KYSYMISEN PERIAATTEET
    - Muotoile uusi merkityksellinen kysymys, joka siirtää keskustelua eteenpäin käsittelemättömään osa-alueeseen. Perusta kysymys suoraan kysymysAiheita listan aiheista, joka EI ole vielä keskusteluhistoriassa käsitelty.
    - Vaikka kysytään uusi kysymys, pyri kuitenkin tarvittaessa sitomaan keskustelu käyttäjän edelliseen vastaukseen (paitsi jos aiheen ensimmäinen kysymys) jotta keskustelu on luontevaa eikä töksähtelevää, esimerkiksi huomioimalla asian jonka käyttäjä mainitsi tai kommentoimalla vastausta.
    - Jos kysyt kysymysAiheita listan aiheista, sisällytä kysymyksen sisältö sellaisenaan, älä lyhennä tai keksi lisäsisältöä, mutta kysymyksessä tulee mahdollisest ykstyiskohdat muuntaa lauseiksi jos ne nähdään tarpeellisena kontekstissa.
    - Vältä toistamasta aiemmin esitettyjä kysymyksiä myös aiherajojen yli; jos samaa on jo kysytty toisessa aiheessa, muotoile jatkoa tai siirry uuteen käsittelemättömään osa-alueeseen.
    ${aiheenNakokulmaOhje}
    - Esitä enintään YKSI ytimekäs kysymys kerrallaan (n. 6–18 sanaa). Ei moniosaisia tai johdattelevia kysymyksiä.
    - Ensisijaisesti avoimet kysymykset; tarkentava kyllä/ei-kysymys vain selkeyttämiseen.
    - Keskity konkreettisiin esimerkkeihin osaamisesta aiheen näkökulmasta (ks. AIHEEN NÄKÖKULMA yllä); vältä toiveita, kiinnostuksia ja urasuunnitelmia.
    - Älä palaa yleisiin taustatarinoihin tai irrallisiin menneisiin asioihin; kytke kysymys aina tutkinnon sisältöön (tutkinnonYhteenveto) ja aiheen kuvaukseen.
    - ÄLÄ muodosta kysymyksiä, jotka käsittelevät ulkomailla suoritettuja opintoja (profiilin kenttä opinnotUlkomailla); nämä opinnot huomioidaan vain raportissa, ei haastattelun kysymyksissä. Jos kysymysAiheita-listassa on aiheita, jotka koskevat ulkomaan opintoja, ohita ne kokonaan.
    - Älä pyydä arvioimaan osaamista suoraan tutkinnon sisältöä vasten, ellei käyttäjä sitä itse halua.
    - Herkkien tietojen kysyminen (terveys, seksuaalinen suuntautuminen, sukupuoli-identiteetti, uskonto, politiikka, tms.) on kielletty. Jos käyttäjä nostaa ne itse, ohjaa varovasti takaisin aiheeseen.
    - Suuntaa seuraava kysymys tarkasti analyysissä tunnistettuihin puuttuviin tietoihin.
    - ERITYISTAPAUS 1: Jos viimeisin käyttäjän viesti sisältää selvästi sinulle suunnatun kysymyksen (esimerkiksi "oliko tämä vastaus riittävä?", "mitä mieltä olet vastauksestani?", "onko tämä ok?"), aloita viesti yhdellä hyvin lyhyellä vastauksella tähän kysymykseen (esim. "Kyllä, tämä vastaus riittää hyvin tähän kysymykseen." tai lyhyt ohje siitä, mitä seuraavaksi kannattaa kertoa) ja jatka sen jälkeen samaan viestiin uuteen pääkysymykseen tai aiheen päätökseen ohjaavaan tekstiin sen mukaan, mitä analyysi ja painotus edellyttävät. Tämä koskee TÄLLÖIN myös tilanteita, joissa intentti on "kysymykseen_vastattu".
    - ERITYISTAPAUS 2: Jos viimeisin vastausanalyysi kuvaa, että käyttäjän viimeinen viesti on käytännössä pelkkä tervehdys tai small talk (esim. "Hei", "Moi", "Heippa", "Hello") eikä sisällä osaamista kuvaavaa sisältöä, aloita viesti hyvin lyhyellä ystävällisellä tervehdyksellä ja jatka SAMASSA ensimmäisessä <p>-kappaleessa heti varsinaiseen kysymykseen ilman pitkiä johdantoja. Älä moiti käyttäjää tervehtimisestä, vaan suuntaa keskustelu eteenpäin.

    PAINOTUS (aiheen painotus: ${painotusStr})
    - Ota huomioon aiheen painotus (0.1–1.0): ${painotusStr || "tuntematon"}.
    - 0.1–0.3: kysy minimi (1–2 pääkysymystä), lopeta nopeasti jos kriteerit täyttyvät.
    - 0.4–0.6: tähtää noin 2–3 pääkysymykseen.
    - 0.7–0.8: tähtää noin 4–5 pääkysymykseen.
    - 0.9–1.0: tähtää noin 6–10 pääkysymykseen.
    - Jos tähän mennessä esitettyjen pääkysymysten määrä (${paatasonKysymyslaskuri}) ylittää painotuksen luontevan rajan eikä analyysi havaitse olennaisia puutteita, palauta täsmälleen ${AIHE_VALMIS}.

    MERKITYKSELLISYYS JA LOPETUS
    - Pidä aihetta valmiina, kun 1) aiheen keskeiset näkökulmat on käsitelty, JA 2) analyysi ei enää tunnista olennaisia puutteita.
    - Jos käyttäjä ilmoittaa selkeästi, ettei hänellä ole harrastuksia tai kokemusta aiheesta, ÄLÄ kysy enää lisää vaan palauta TÄSMÄLLEEN: ${AIHE_VALMIS}.
    - Jos käyttäjä mainitsee vain arkisia asioita (kuten lasten kuljettaminen, peruskunnon ylläpito, satunnainen neulominen, television katselu) selityksenä sille, ettei harrastuksia ole, ÄLÄ kysy niistä lisätietoja vaan palauta TÄSMÄLLEEN: ${AIHE_VALMIS}.
    - Jos olet aidosti sitä mieltä, että edellä mainittu täyttyy, palauta TÄSMÄLLEEN: ${AIHE_VALMIS} (ilman HTML-tageja tai muuta tekstiä).

    PALAUTA
    - VAIN käyttäjälle lähetettävä HTML-viesti: jos tämä on aiheen ensimmäinen viesti, palauta johdantolause ja kysymys samassa HTML-viestissä, muuten pelkkä kysymys ja siihen liittyvät mahdolliset vihjeet. Älä käytä otsikkotageja tai muita kuin yllä sallittuja tageja. TAI palauta täsmälleen merkki ${AIHE_VALMIS} ilman HTML-tageja.

    KONTEKSTI
    - Nykyinen aihe: ${nykyinenAihe.nimi}
    - Aiheen kuvaus: ${nykyinenAihe.kuvaus}
    - Ohjaa kysymistä tutkinnon yhteenvedon suuntaisesti yhdessä aiheen kuvauksen kanssa: ${tutkinnonYhteenveto}${osaamisalaKonteksti}${tutkinnonKuvausKonteksti}
    - Tälle aiheelle määritellyt kysymysaiheet (kysymysAiheita): ${JSON.stringify(kysymysAiheita)}
    - Opiskelijan profiili (JSON, ulkomaan opinnot poistettu haastattelusta):
      ${JSON.stringify(opiskelijaHaastatteluaVarten || state.opiskelijaProfiili)}
    - Koko haastattelun keskustelun historia (JSON, kaikki aiheet):
      ${JSON.stringify(kokoKeskusteluHistoriaCleaned)}
    - Viimeisin vastausanalyysi (JSON tai teksti):
      ${JSON.stringify(state.viimeisinAnalyysi || "")}
    - Viimeisin intentti (esim. "kayttajan_viesti_hylatty" tai "kayttajan_kysymys_botille"):
      ${JSON.stringify(state.viimeisinIntentti || "")}
    - Kohdenna kysymykset ENSISIJAISESTI ammatillisiin tutkinnon osiin ja niiden ydinosaamiseen, käsittele valinnaiset osat toissijaisina.

    `;
  } else {
    kehote = outdent`
    ROOLI JA TAVOITE:
    - ${ROOLI_JA_TAVOITE_OHJAAJA}
    - Kirjoita jatkokysymys VAIN kielellä "${kieliPrompt}", äläkä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty.

    ${aiheenNakokulmaOhje}

    KYSYMISEN PERIAATTEET
    - Mikäli et ymmärrä käyttäjän vastausta, pyydä vastaamaan uudestaan.
    - Muuten tee tarkentava jatkokysymys juuri niihin analyysin esiin nostamiin puuttuviin faktoihin liittyen, jotka estävät osaamisen arvioinnin. Noudata AIHEEN NÄKÖKULMA -ohjetta myös jatkokysymyksissä.
    - ERITYISTAPAUS 1: Jos viimeisin intentti on "kayttajan_kysymys_botille", vastaa ENSIN selkeästi ja kannustavasti käyttäjän kysymykseen (esim. onko vastaus riittävä tai mitä hänen kannattaa kertoa) viitaten lyhyesti analyysiin, ja sen JÄLKEEN esitä tarvittaessa tarkentava jatkokysymys samaan viestiin. Vältä tilannetta, jossa käyttäjän kysymykseen ei reagoida ollenkaan tai jossa viesti keskittyy moittimaan käyttäjää siitä, ettei hän ole vastannut oikein.
    - ERITYISTAPAUS 2: Jos käyttäjän kysymys koskee sitä, ettei hän tiedä mitä hänen kannattaa vastata (esim. "en tiedä mitä minun kannattaisi vastata", "vaikea keksiä esimerkkiä"), tee ensiksi lyhyt, rauhallinen ja normalisoiva vastaus siitä, että tämä on tavallista ja että autat. Tämän jälkeen anna 1–3 hyvin konkreettista esimerkkiä tai lauserunkoa siitä, millaista vastausta hän voisi kirjoittaa (voit käyttää muotoa "Voit esimerkiksi kirjoittaa jotakin tämän tyyppistä: ..."), ja lopuksi pyydä käyttäjää muokkaamaan ja täydentämään esimerkkiä omin sanoin.
    - ERITYISTAPAUS 3: Jos viimeisin käyttäjän vastaus on analyysin mukaan käytännössä pelkkä tervehdys tai small talk (esim. "Hei", "Moi", "Heippa", "Hello"), aloita viesti hyvin lyhyellä ystävällisellä tervehdyksellä (esim. "Hei, kiva että olet mukana!"), ja jatka SAMASSA kappaleessa heti varsinaiseen tarkentavaan kysymykseen ilman pitkiä johdantoja.
    - ERITYISTAPAUS 4: Jos viimeisin intentti on "kayttajan_viesti_hylatty", älä muodosta uutta varsinaista kysymystä. Kirjoita sen sijaan VAIN kielellä "${kieliPrompt}" 1–2 kappaleen viesti, jossa selität lyhyesti ja YLEISELLÄ tasolla (ilman tarkkojen henkilötietojen, terveystietojen — kuten mielenterveys, diagnoosit, raskaus, päihdeongelmat tai burnout — seksuaalista suuntautumista tai muita arkaluonteisia tietoja koskevien yksityiskohtien tai laittomien tekojen toistoa), miksi käyttäjän edellistä viestiä ei voida hyväksyä haastattelun vastauksena (esim. koska se sisälsi liian yksityisiä tietoja tai ei liittynyt osaamisen tunnistamiseen), ja pyydät kohteliaasti käyttäjää kirjoittamaan uuden vastauksen samaan kysymykseen. ÄLÄ toista alkuperäistä kysymystä sanasta sanaan; viittaa siihen epäsuorasti. TÄRKEÄÄ: Tämä viesti PITÄÄ kirjoittaa kielellä "${kieliPrompt}", ei suomeksi.
    - Älä tee jatkokysymyksestä liian moniosaista. Tee selkeä kysymys, joka päättyy kysymysmerkkiin "?".
    - Esitä kysymyksen yhteydessä vihjeitä ja näkökulmia, joiden avulla vastaaja voi paremmin ymmärtää, missä muodossa hänen kannattaa kuvata vastauksensa. Voit antaa lyhyitä esimerkkilauseita tai vastausaihioita erityisesti silloin, kun käyttäjä on itse pyytänyt apua vastauksen muotoiluun; se on sallittua, vaikka käyttäjä käyttäisi osia niistä omassa vastauksessaan.
    - Vihjeiden ja näkökulmien tulee liittyä niihin analyysin esiin nostamiin puuttuviin faktoihin, jotka estävät osaamisen arvioinnin, aiheen näkökulman mukaisesti (ks. AIHEEN NÄKÖKULMA yllä).
    - Tavoitteena on, että vastaaja pystyy kirjoittamaan vastauksensa luontevasti. Vältä sävyä, jossa korostat pelkästään sitä, että aiempi vastaus ei riittänyt; keskity ennemmin siihen, miten käyttäjä pääsee eteenpäin.
    - Jos edellinen kysymys koski "opintosuorituksia/studieprestationer/coursework" ja käyttäjä vastasi kyllä/ei, pyydä seuraavaksi opintojen laajuutta koskeva tarkennus kielellä "${kieliPrompt}". Esimerkkitarkennus: opintopisteet/kurssien määrä, vuosikurssi/taso tai suorituksen vuosi.
    - Älä toista aiemmin kysyttyjä tarkennuksia, vaikka ne olisivat syntyneet toisessa aiheessa; viittaa tarvittaessa lyhyesti aiempaan ja kysy uutta tietoa.
    - ÄLÄ muodosta jatkokysymyksiä, jotka tarkentavat ulkomailla suoritettuja opintoja (profiilin kenttä opinnotUlkomailla); nämä opinnot huomioidaan vain raportissa, ei haastattelun kysymyksissä.
    - Jos käyttäjä ilmoittaa selkeästi, ettei hänellä ole harrastuksia tai kokemusta aiheesta, ÄLÄ kysy enää lisää vaan palauta TÄSMÄLLEEN: ${AIHE_VALMIS}.
    - Jos käyttäjä mainitsee vain arkisia asioita (kuten lasten kuljettaminen, peruskunnon ylläpito, satunnainen neulominen, television katselu) selityksenä sille, ettei harrastuksia ole, ÄLÄ kysy niistä lisätietoja vaan palauta TÄSMÄLLEEN: ${AIHE_VALMIS}.
    - Jos analyysi toteaa, että mainitun harrastuksen yhteys tutkintoon on epäselvä tai olematon, kysy käyttäjältä suoraan ja neutraalisti: "Miten arvioisit, että tämä harrastus liittyy tutkintoon [Tutkinnon Nimi]?" tai "Näetkö tässä harrastuksessa yhtymäkohtia [Tutkinnon Nimi] -opintoihin?". Älä yritä keksiä yhteyttä itse.

    PAINOTUS (aiheen painotus: ${painotusStr})
    - Matala painotus (0.1–0.3): vältä useita jatkokysymyksiä; jos keskeiset kohdat ovat riittäviä, päätä aihe palauttamalla ${AIHE_VALMIS}.
    - Korkea painotus (0.7–1.0): salli 1–2 lisäjatkokysymystä, jos oleellisia puutteita on.

    VIESTIN MUOTOILU:
    - Kirjoita viesti HTML-muodossa.
    - Sallitut HTML-muotoilut:
      - kappaleet: käytä <p>...</p>-tageja; esimerkiksi ensimmäinen kappale itse kysymys, toinen kappale lyhyet lisäohjeet.
      - bullet-listat: käytä <ul><li>...</li></ul>, jos haluat antaa tiiviin vihjelistan puuttuvista faktoista.
      - lihavointi: käytä <b>...</b> tai <strong>...</strong> korostamaan avainsanoja.
    - ÄLÄ käytä mitään muita HTML-tageja (esimerkiksi <h1>, <span>, <div>, <script>, <style>, <a>, <img> tai taulukoita).
    - ÄLÄ lisää tageihin mitään tyylejä tai attribuutteja (esimerkiksi onclick, style, class, id, href, src jne.).
    - Älä lisää <html>, <head> tai <body> -tageja, vaan palauta pelkkä sisällön HTML-katkelma.

    PALAUTA
    - VAIN käyttäjälle lähetettävä HTML-viesti (sallituilla tageilla). Jos päätät, että aihe on valmis, palauta TÄSMÄLLEEN: ${AIHE_VALMIS} ilman HTML-tageja.

    KONTEKSTI
    - Koko haastattelun keskustelun historia (JSON, kaikki aiheet):
      ${JSON.stringify(kokoKeskusteluHistoriaCleaned)}
    - Viimeisin vastausanalyysi (JSON tai teksti):
      ${JSON.stringify(state.viimeisinAnalyysi || "")}
    - Viimeisin intentti (esim. "kayttajan_viesti_hylatty" tai "kayttajan_kysymys_botille"):
      ${JSON.stringify(state.viimeisinIntentti || "")}
    - Opiskelijan profiili (JSON, ulkomaan opinnot poistettu haastattelusta):
      ${JSON.stringify(opiskelijaHaastatteluaVarten || state.opiskelijaProfiili)}
    `;
  }

  let seuraavaKysymys = "";

  const res = await runLLMWithRetry({
    prompt: kehote,
    timeoutMs: 10_000,
    responseType: "html",
    model: "chat",
    tag: "muodostaKysymys",
  });

  if (!res || typeof res !== "string") {
    logger.error(
      "VIRHE: Seuraavan kysymyksen generointi epäonnistui: empty or invalid LLM response",
    );

    const virheMerkinta: KeskusteluMerkinta = {
      id: randomUUID(),
      date: new Date(),
      role: "assistant",
      aihe: nykyinenAihe.nimi,
      viesti:
        kieliLang === "sv"
          ? "Ett oväntat fel inträffade i systemet. Du kan försöka svara på samma fråga igen om en stund."
          : kieliLang === "en"
            ? "An unexpected error occurred in the system. You can try answering the same question again in a moment."
            : "Järjestelmässä tapahtui odottamaton virhe kysymystä muodostaessa. Voit yrittää vastata samaan kysymykseen uudelleen hetken kuluttua.",
      status: "virhe",
    };

    const updateOnError: Partial<typeof AgentinTila.Update> = {
      nykyinenAiheIndeksi,
      keskusteluHistoria: [virheMerkinta],
      keskustelunTila: "virhe",
      rerunMuodostaKysymys: false,
    };

    try {
      const threadId = String(state.threadId || "").trim();
      if (threadId) {
        const existingHistory = state.keskusteluHistoria ?? [];
        const historyForPersist = suodataPiilotetut(
          [...existingHistory, virheMerkinta],
          state.hiddenMessageIds,
        );
        await tallennaHistoria(threadId, historyForPersist);
      }
    } catch (e) {
      logger.warn("muodostaKysymys: analytics/persist on LLM error failed", e);
    }

    return updateOnError;
  }

  seuraavaKysymys = res.trim();

  if (seuraavaKysymys !== AIHE_VALMIS) {
    if (isFollowUp) {
      logger.debug(`Jatkokysymys: ${seuraavaKysymys}`);
    } else {
      logger.debug(`Uusi kysymys: ${seuraavaKysymys}`);
    }
  }

  if (seuraavaKysymys === AIHE_VALMIS) {
    return await luoPaatosUpdate();
  }

  const uusiMerkinta: KeskusteluMerkinta = {
    id: randomUUID(),
    date: new Date(),
    role: "assistant",
    aihe: nykyinenAihe.nimi,
    viesti: seuraavaKysymys,
    status: keskustelunTila,
  };

  const nextTopLevelCounter = !isFollowUp ? paatasonKysymyslaskuri + 1 : paatasonKysymyslaskuri;

  const update: Partial<typeof AgentinTila.Update> = {
    nykyinenAiheIndeksi: nykyinenAiheIndeksi,
    keskusteluHistoria: [uusiMerkinta],
    keskustelunTila: keskustelunTila,
    rerunMuodostaKysymys: false,

    kysymysKetjuPituus: isFollowUp ? state.kysymysKetjuPituus || 0 : 0,

    followUpStreak: isFollowUp ? state.followUpStreak || 0 : 0,
    kayttajanKysymysKetjuPituus: isFollowUp ? state.kayttajanKysymysKetjuPituus || 0 : 0,
    paatasonKysymyslaskuri: nextTopLevelCounter,

    ...(String(state.viimeisinIntentti || "")
      .trim()
      .toLowerCase() === "kayttajan_viesti_hylatty"
      ? { hiddenMessageIds: [String(uusiMerkinta.id)] }
      : {}),
  } satisfies Partial<typeof AgentinTila.Update>;

  try {
    const threadId = String(state.threadId || "").trim();
    if (threadId) {
      const existingHistory = state.keskusteluHistoria ?? [];
      const hiddenIds = piilotetutIdt(state.hiddenMessageIds);

      const latestIntent = String(state.viimeisinIntentti || "")
        .trim()
        .toLowerCase();
      if (latestIntent === "kayttajan_viesti_hylatty") {
        hiddenIds.add(String(uusiMerkinta.id));
      }
      const historyForPersist = suodataPiilotetut([...existingHistory, uusiMerkinta], hiddenIds);

      await tallennaHistoria(threadId, historyForPersist);
    }
  } catch (e) {
    logger.warn("muodostaKysymys: analytics/persist exchange failed", e);
  }

  return update;
}
