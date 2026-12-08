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

import type {
  AmmatillinenKoulutus,
  AmmattikorkeakouluKoulutus,
  LocalizedString,
  LukioKoulutus,
  OpiskelijaKoulutus,
  OpiskelijaTyokokemus,
  RaporttiData,
  RaporttiOsaAlue,
  RaporttiOsaaminenKohta,
  RaporttiUnitAnalyysi,
  RaporttiYtoTiedot,
  VapaaAjanOsaaminen,
  YliopistoKoulutus,
  YtoLahde,
} from "@ostu/models";
import { ilmanYtoLahteita, resolveLocalizedString } from "@ostu/models";
import { logger } from "@ostu/utils";
import outdent from "outdent";
import { kirjaaTilasto, type TutkintoTiedot } from "../../services/analyticsService";
import type {
  Lang,
  RakenneNodeLocalized,
  RakenneNodeLocalizedUnit,
} from "../../services/eperusteetService";
import {
  EperusteetService,
  pruneRakenneByOsaamisala,
  ryhmaNimiMatchesTokens,
  YTO_RYHMA_NIMI_TOKENS,
} from "../../services/eperusteetService";
import { keraaOsaTulokset } from "../../services/statisticsMappers";
import {
  arvioiYto,
  merkitseTunnistamattomatYtoRyhmat,
  osaAlueetYtoOsalle,
  paatteleKohdeKausi,
  paatteleYtoOsa,
  ytoOsanTaso,
} from "../../services/ytoSaannot";
import { suodataPiilotetut } from "../historiaSuodatus";
import { runLLMWithRetry } from "../llm";
import type { AgentinTila, AgentinTilaState } from "../schemas/agentinTila";

/** LLM:n palauttama harrastusrivi; kentät tarkistetaan käytettäessä. */
type HarrastusRivi = {
  Nimi?: unknown;
  nimi?: unknown;
  Vuodet?: unknown;
  vuodet?: unknown;
  Lisätiedot?: unknown;
  lisatiedot?: unknown;
} | null;

const LLM_MIN_INTERVAL_MS = 200;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let lastLLMStart = 0;
let throttleQueue: Promise<void> = Promise.resolve();

async function throttleLLMStart(): Promise<void> {
  throttleQueue = throttleQueue
    .then(async () => {
      const now = Date.now();
      const elapsed = now - lastLLMStart;
      const wait = LLM_MIN_INTERVAL_MS - elapsed;
      if (wait > 0) {
        await sleep(wait);
      }
      lastLLMStart = Date.now();
    })
    .catch((err) => {
      logger.warn("[raportti][LLM] throttle failed:", err);

      lastLLMStart = Date.now();
    });

  await throttleQueue;
}

/**
 * Rinnakkaisten LLM-kutsujen yläraja raportin unit-arvioinnissa.
 *
 * Suuren tutkinnon (esim. sosiaali- ja terveysalan perustutkinto)
 * rakennepuussa on satoja tutkinnon osan esiintymää. `mapNode` käynnistää
 * ne kaikki `Promise.all`-haaroissa, joten ilman ylärajaa lähes kaikki
 * unit-arviot olisivat yhtä aikaa lennossa. Pelkkä `throttleLLMStart`
 * porrastaa vain kutsujen *aloitukset* (200 ms välein) eikä rajoita
 * samanaikaisten kutsujen määrää, jolloin LLM-backend ylikuormittuu,
 * kutsut aikakatkaistaan 30 s kohdalla ja koko raportin generointi
 * epäonnistuu. Tämä semafori pitää lennossa olevien kutsujen määrän
 * hallittuna.
 *
 * Oletus on laskettu 6:sta 3:een, koska tuotantolokeissa havaittiin,
 * että 6 rinnakkaista "think"-mallin kutsua kyllästää Azure OpenAI
 * -deploymentin niin, että lähes jokainen kutsu aikakatkaistaan 30 s
 * kohdalla (`AbortError`, ei 429) → 2 yritystä epäonnistuu ja koko
 * raportti kaatuu. Pienempi rinnakkaisuus antaa yksittäisille kutsuille
 * enemmän läpäisyä, jolloin ne ehtivät valmistua alle 30 s. Jos
 * deploymentin TPM/RPM-kiintiötä nostetaan, arvoa voi nostaa
 * ympäristömuuttujalla `RAPORTTI_LLM_MAX_CONCURRENCY` (oletus 12).
 */
const LLM_MAX_CONCURRENCY = (() => {
  const raw = process.env.RAPORTTI_LLM_MAX_CONCURRENCY;
  const n = raw != null && raw.trim() !== "" ? Number(raw) : Number.NaN;
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 12;
})();

let activeLLMCount = 0;
const llmSlotWaiters: Array<() => void> = [];

function acquireLLMSlot(): Promise<void> {
  if (activeLLMCount < LLM_MAX_CONCURRENCY) {
    activeLLMCount += 1;
    return Promise.resolve();
  }
  // Slotti vapautuu myöhemmin `releaseLLMSlot`-kutsussa, joka herättää tämän
  // odottajan vähentämättä laskuria — slotti siirtyy suoraan meille.
  return new Promise<void>((resolve) => llmSlotWaiters.push(resolve));
}

function releaseLLMSlot(): void {
  const next = llmSlotWaiters.shift();
  if (next) {
    next();
  } else {
    activeLLMCount = Math.max(0, activeLLMCount - 1);
  }
}

/**
 * Muodostaa LLM:n palauttamasta JSON-objektista `LocalizedString`-arvon. Poimii
 * vain merkkijonokentät `fi`/`sv`/`en` ja trimmaa ne; tyhjät kielet jätetään pois,
 * jolloin renderöinnin fallback-järjestys (resolveLocalizedString) hoitaa
 * puuttuvat kielet. Käytetään raportin LLM-tekstien (yhteenveto, harrastukset,
 * unit-analyysi) kolmikielistämiseen.
 */
function toLocalizedString(raw: unknown): LocalizedString {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const out: LocalizedString = {};
  const fi = pick(obj.fi);
  const sv = pick(obj.sv);
  const en = pick(obj.en);
  if (fi) out.fi = fi;
  if (sv) out.sv = sv;
  if (en) out.en = en;
  return out;
}

function computeWorkExperienceYears(tyokokemus: OpiskelijaTyokokemus[]): number {
  const now = new Date();
  let totalMonths = 0;
  for (const tk of tyokokemus) {
    if (tk.alkuVuosi == null) continue;
    const startMonth = (tk.alkuKuukausi ?? 1) - 1;
    const start = new Date(tk.alkuVuosi, startMonth);
    const end = tk.loppuVuosi != null ? new Date(tk.loppuVuosi, (tk.loppuKuukausi ?? 12) - 1) : now;
    const months =
      (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
    totalMonths += Math.max(0, months);
  }
  return Math.round((totalMonths / 12) * 10) / 10;
}

export async function raportti(state: AgentinTilaState) {
  const threadId = String(state.threadId || "").trim();
  logger.info(`[${threadId}] Aloitetaan raportin luonti`);

  const rawLang = state.kieli;
  const kieliPrompt = state.kieliPrompt;
  if (!rawLang || !kieliPrompt) {
    throw new Error(
      "AgentinTila.kieli/kieliPrompt puuttuu; aloitaHaastattelu ei ole asettanut kieltä.",
    );
  }
  const kieliLang = rawLang as Lang;
  // Lukupolku ajetaan profiilin tunnisteella; `tutkintoId` jää analytiikkaan.
  const profiiliIdStr = String(state.profiiliId ?? state.tutkintoId);
  const tutkinnonNimi = state.tutkinnonNimi;
  // Osaamisalakonteksti raporttiin.
  // - Asetettu osaamisala → liitetään otsikkoon/yhteenvetoon, esim.
  //   "Ravintola- ja catering-alan perustutkinto, ruokapalvelun osaamisala (Kokki)".
  // - "Ei vielä valittu" (osaamisalaNimi="") → osaamisalaa ei mainita
  //   raportissa erillisellä rivillä; LLM voi käyttää tutkinnon yleisnimeä.
  const osaamisalaNimi = String(state.osaamisalaNimi || "");
  const osaamisalaTutkintonimike = String(state.osaamisalaTutkintonimike || "");
  const osaamisalaKonteksti = osaamisalaNimi
    ? osaamisalaTutkintonimike
      ? `\n      Osaamisala: ${osaamisalaNimi} (${osaamisalaTutkintonimike})`
      : `\n      Osaamisala: ${osaamisalaNimi}`
    : "";

  const historyArr = Array.isArray(state.keskusteluHistoria) ? state.keskusteluHistoria : [];
  if (historyArr.length === 0) {
    throw new Error(
      "keskusteluhistoria on tyhjä. Suorita haastattelu loppuun ennen raportin pyytämistä.",
    );
  }

  const siivottuHistoria = suodataPiilotetut(historyArr, state.hiddenMessageIds);

  logger.debug("Luodaan raportti tutkinnon nimellä: ", tutkinnonNimi);

  const opiskelija = state.opiskelijaProfiili ?? {
    opinnot: {
      perusKoulu: {
        status: "osittain_tai_epavarma",
        valmistumisvuosi: null,
        suoritettuSuomessa: null,
      },
      koulutukset: [],
    },
    opinnotUlkomailla: {
      suorittanut: false,
      opinnot: [],
    },
    luvatJaKortit: { items: [] },
    tyokokemus: [],
  };

  /**
   * Profiili LLM-kehotteita varten: YTO-sääntömoottorin lähdedata karsitaan,
   * koska se on satoja rivejä oppiaine- ja moduulitason suorituksia eikä
   * kielimalli käytä sitä mihinkään (YTO arvioidaan sääntöpohjaisesti).
   */
  const OpiskelijaKehotteeseen = ilmanYtoLahteita(opiskelija);

  const OpiskelijaIlmanLupiaJaKortteja = (() => {
    try {
      const clone = JSON.parse(JSON.stringify(OpiskelijaKehotteeseen));
      if (clone && typeof clone === "object") {
        delete clone.luvatJaKortit;
      }
      return clone;
    } catch {
      return OpiskelijaKehotteeseen;
    }
  })();

  // Ruotsinkielisissä teksteissä käytetään aina sanaa "studerande". Koska raportin
  // LLM-tekstit tuotetaan nyt kaikilla kolmella kielellä (alkuperäinen kieli +
  // käännökset), ohje annetaan aina alkuperäisestä kielestä riippumatta.
  const kieliLisaohje = `- Använd alltid ordet "studerande" (inte "student" eller "elev") på svenska.\n      `;
  // Avaimet fi/sv/en JSON-tulosteissa: alkuperäinen kieli kirjoitetaan ensin ja
  // muut kielet ovat sen uskollisia käännöksiä (ei uutta arviointia).
  const jsonKieliOhje =
    'Palauta JSON-objekti avaimilla "fi" (suomi), "sv" (ruotsi) ja "en" (amerikanenglanti).';

  let yhteenvetoLocalized: LocalizedString = {};
  {
    const kehote = outdent`
      Kirjoita tiivis yhteenveto opiskelijasta opiskelijaprofiilin ja haastattelun perusteella (noin 4-8 virkettä tietojen laajuuden mukaan). Laadi yhteenveto ENSIN kielellä "${kieliPrompt}" ja KÄÄNNÄ se sen jälkeen muille pyydetyille kielille muuttamatta sisältöä tai merkitystä (älä arvioi uudelleen, vain käännä).

      Tutkinnon nimi: ${tutkinnonNimi}${osaamisalaKonteksti}

      Opiskelijan profiili (JSON):
      ${JSON.stringify(OpiskelijaKehotteeseen)}

      Keskusteluhistoria (JSON, siivottu, ilman hylättyjä viestejä):
      ${JSON.stringify(siivottuHistoria)}

      Ohjeistus:
      ${kieliLisaohje}- Painota ammatillisia tutkinnon osia ja niihin liittyvää tekemistä.
      - Hyödynnä opiskelijaprofiilin "liittyyTutkintoon" -merkintää: priorisoi tiedot, joissa arvo on "liittyy", ja toissijaisesti "saattaa_liittya"; älä huomioi tietoja, joissa arvo on "ei_liity".
      - Käytä AINA selkeää kappalejakoa, jotta teksti on helppolukuista.

      ${jsonKieliOhje} Jokaisen arvon tulee olla yhteenveto kyseisellä kielellä, ilman esipuhetta tai jälkikommentteja. Palauta VAIN JSON ilman koodiaitoja.
    `;
    const res = await runLLMWithRetry({
      prompt: kehote,
      // Kolmikielinen tuotos (fi/sv/en) kasvattaa vastauksen kokoa, joten
      // "think"-mallille annetaan enemmän aikaa kuin yksikielisessä versiossa.
      timeoutMs: 45_000,
      responseType: "json",
      model: "think",
      tag: "raportti_yhteenveto",
    });
    yhteenvetoLocalized = toLocalizedString(res);
    if (!resolveLocalizedString(yhteenvetoLocalized, kieliLang, kieliLang).trim()) {
      logger.error("raportti: LLM-yhteenveto epäonnistui: tyhjä tai virheellinen vastaus");
      throw new Error("LLM step failed: raportti_yhteenveto");
    }
  }

  const opinnot = opiskelija.opinnot ?? {
    perusKoulu: { status: "osittain_tai_epavarma", valmistumisvuosi: null },
    koulutukset: [],
  };
  const luvatJaKortit = opiskelija.luvatJaKortit ?? { items: [] };
  const opinnotUlkomailla = opiskelija.opinnotUlkomailla ?? {
    suorittanut: false,
    opinnot: [],
  };
  const tyokokemus = Array.isArray(opiskelija?.tyokokemus) ? opiskelija.tyokokemus : [];
  let vapaaAikaJaHarrastukset: VapaaAjanOsaaminen[] = [];
  {
    const kokoHistoria = siivottuHistoria;
    if (kokoHistoria.length > 0) {
      const yksinkertaistettuHistoria = kokoHistoria.map((e) => ({
        role: e?.role,
        aihe: e?.aihe,
        viesti: e?.viesti,
      }));
      const historiastaPoimintaPrompt = outdent`
        Saat opiskelijan haastattelun keskusteluhistorian (JSON). Poimi sieltä opiskelijan vapaa-ajan harrastukset ja kiinnostuksen kohteet.
        Käytä ENSISIJAISESTI käyttäjän ("user") vastauksia; assistentin ("assistant") viestit antavat vain kontekstia.
        Laadi tekstikentät ENSIN kielellä "${kieliPrompt}" ja KÄÄNNÄ ne sen jälkeen muille pyydetyille kielille muuttamatta sisältöä (älä keksi uutta tietoa, vain käännä).
        Muodosta 3–8 riviä, jos tietoa on. Jokaisessa rivissä:
        - "Nimi": harrastuksen nimi (yksi sana tai lyhyt fraasi) objektina { "fi": "...", "sv": "...", "en": "..." }.
        - "Vuodet": kokemus vuosina kokonaislukuna, jos ilmenee; muuten null. Sama luku kaikilla kielillä (ei käännettävä).
        - "Lisätiedot": enintään 3 kpl lyhyitä, pilkulla erotettavia lauseenosia. Jokainen alkio on objekti { "fi": "...", "sv": "...", "en": "..." }.

        HUOMIOITAVAA:
        - ÄLÄ poimi asioita, jotka käyttäjä on maininnut vain selityksenä sille, miksi hänellä EI ole harrastuksia (esim. lasten kuskaaminen, peruskunnon ylläpito, arkiset kotityöt, satunnainen lenkkeily, satunnainen neulominen).
        - Huomioi vain harrastukset, joilla on osaamisen tunnistamisen kannalta merkitystä (esim. vapaaehtoistyö, järjestötoiminta, tavoitteellinen urheilu, kädentaidot).
        - Jos harrastus on mainittu "satunnaisena" tai "ei merkittävänä" tai vain ajankuluna ilman tavoitteellisuutta, ÄLÄ lisää sitä listalle.
        - Jos harrastuksen yhteys tutkintoon on epäselvä eikä käyttäjä ole pystynyt perustelemaan yhteyttä kysyttäessä, ÄLÄ lisää sitä listalle.
        - Jos käyttäjä sanoo "ei ole harrastuksia" tai "ei merkittäviä harrastuksia", älä keksi niitä väkisin arkisista asioista tai pienistä maininnoista.

        Keskusteluhistoria (JSON):
        ${JSON.stringify(yksinkertaistettuHistoria)}

        ${kieliLisaohje.trim()}
        Palauta VAIN JSON-taulukko, jonka jokaisessa alkiossa on avaimet "Nimi", "Vuodet" ja "Lisätiedot" yllä kuvatussa muodossa. Älä lisää selityksiä tai koodiaitoja.
      `;
      const parsed1 = await runLLMWithRetry({
        prompt: historiastaPoimintaPrompt,
        // Nimi + lisätiedot nyt kolmella kielellä → suurempi tuotos, lisää aikaa.
        timeoutMs: 45_000,
        responseType: "json",
        model: "chat",
        tag: "raportti_harrastukset_historia",
      });
      if (!parsed1 || !Array.isArray(parsed1)) {
        logger.error(
          "raportti: harrastukset_historia LLM-vaihe epäonnistui: tyhjä tai virheellinen JSON-vastaus",
        );
        throw new Error("LLM step failed: raportti_harrastukset_historia");
      }

      const capFirstStr = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
      const lowerFirstStr = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
      const mapLocalized = (ls: LocalizedString, fn: (s: string) => string): LocalizedString => {
        const out: LocalizedString = {};
        if (ls.fi) out.fi = fn(ls.fi);
        if (ls.sv) out.sv = fn(ls.sv);
        if (ls.en) out.en = fn(ls.en);
        return out;
      };
      const isEmptyLs = (ls: LocalizedString) =>
        !resolveLocalizedString(ls, kieliLang, kieliLang).trim();

      const mapped = (parsed1 as HarrastusRivi[])
        .map((x) => {
          const nimi = mapLocalized(toLocalizedString(x?.Nimi ?? x?.nimi), capFirstStr);
          const vuodetRaw = x?.Vuodet ?? x?.vuodet;
          const vuodet = vuodetRaw == null || vuodetRaw === "" ? null : Number(vuodetRaw);
          const lisatiedotRaw = x?.Lisätiedot ?? x?.lisatiedot;
          const lisatiedotArrRaw: unknown[] = Array.isArray(lisatiedotRaw) ? lisatiedotRaw : [];
          const lisatiedotLs = lisatiedotArrRaw
            .map((d: unknown) => toLocalizedString(d))
            .filter((ls: LocalizedString) => !isEmptyLs(ls));
          const lisatiedot: LocalizedString[] = lisatiedotLs.map(
            (ls: LocalizedString, idx: number) =>
              mapLocalized(ls, idx === 0 ? capFirstStr : lowerFirstStr),
          );
          if (isEmptyLs(nimi)) return null;
          return {
            nimi,
            vuodet: Number.isFinite(vuodet) ? (vuodet as number) : null,
            lisatiedot,
          } as VapaaAjanOsaaminen;
        })
        .filter(Boolean)
        .slice(0, 12) as VapaaAjanOsaaminen[];

      vapaaAikaJaHarrastukset = mapped;
    }
  }

  let rakenne: RaporttiOsaaminenKohta | undefined;
  let ytoTiedot: RaporttiYtoTiedot | undefined;
  try {
    const details = await EperusteetService.getTutkintoDetailsLocalized(profiiliIdStr);

    /**
     * Rajaa rakennepuu opiskelijan valitseman osaamisalan mukaan **ennen** kuin
     * tutkinnon osat arvioidaan raporttiin. Tällöin:
     *
     * - **Asetettu osaamisala** (esim. `"1797"`): raportissa näkyvät
     *   ainoastaan yhteiset pakolliset osat + valitun osaamisalan
     *   pakolliset osat + valinnaiset osat. Muiden osaamisalojen pakolliset
     *   osat jätetään pois.
     * - **"Ei vielä valittu"** (`osaamisalaKoodi == null` ja tutkinnolla
     *   on osaamisaloja): raportille jäävät **kaikkien** osaamisalojen
     *   pakolliset osat, jotta osaamista voi tunnistaa koko tutkintoon
     *   silloin kun opiskelija tekee valintansa vasta myöhemmin.
     *   Osaamisalakohtaiset osat rajataan pois vain haastattelusta;
     *   raportilla valinnan puuttuminen ainoastaan merkitään.
     *   Osaamisalaryhmät säilyvät nimineen, joten opiskelija
     *   näkee mikä osa kuuluu mihin alaan.
     * - **Tutkinto ilman osaamisaloja**: pruning ei muuta rakennetta,
     *   koska kaikki osat ovat joko `yhteinen_pakollinen` tai `valinnainen`
     *   (kaikki tutkinnon pakolliset osat pysyvät mukana).
     *
     * Rajaus on tärkeä ennen kallista LLM-arviointia, koska se
     * (1) rajaa `osaaminenSuhteessaTutkintoon`-rakenteen opiskelijan osaamisalaan
     * kuuluviin osiin ja (2) säästää LLM-kutsuja niiltä unit-solmuilta, joita opiskelijan
     * osaamisala ei kosketa.
     */
    const filteredRakenne = pruneRakenneByOsaamisala(
      details?.rakenne ?? null,
      (state.osaamisalaKoodi as string | null | undefined) ?? null,
      { sisallytaKaikkiIlmanValintaa: true },
    );

    /**
     * Yhteisten tutkinnon osien sääntöarviointi (OPH-3887-2026, liitteet 1–4).
     *
     * Lähteenä on **vain** Oma opintopolku -tuonnin `ytoLahteet` (11.8.2026
     * linjaus): käsin syötetyt esitiedot eivät riitä YTO-osaamisen
     * tunnistamiseen, koska säännöt tarvitsevat oppiaine- ja moduulitason
     * laajuudet. Ilman lähdettä koko YTO-haara jää `ei_tunnistettu`-tasolle
     * eikä sitä paikata LLM:llä.
     */
    const kohdeKausi = paatteleKohdeKausi(details?.voimaantulo);
    const ytoArvio = arvioiYto(
      (opiskelija as { ytoLahteet?: YtoLahde[] } | null | undefined)?.ytoLahteet,
      kohdeKausi,
    );
    if (ytoArvio) {
      ytoTiedot = {
        matriisit: ytoArvio.matriisit,
        kohdeKausi: ytoArvio.kohdeKausi,
        lahteet: ytoArvio.lahteet,
        taydennysMerkintoja: ytoArvio.taydennysMerkintoja,
      };
      logger.info(
        `[raportti][YTO] sääntöarvio: kausi ${ytoArvio.kohdeKausi}, matriisit ` +
          `${ytoArvio.matriisit.join("+") || "-"}, ${ytoArvio.lahteet.length} lähdettä`,
      );
    } else {
      logger.info("[raportti][YTO] ei Opintopolku-lähdettä — YTO-osat jäävät tunnistamatta");
    }

    /**
     * Yhden YTO-tutkinnon osan (esim. "Viestintä- ja vuorovaikutusosaaminen")
     * arvio osa-alueistaan. Ei LLM-kutsua: osa-alueiden vastaavuus on
     * OPH:n taulukossa, eikä sitä tulkita kielimallilla.
     */
    const arvioiYtoYksikko = (
      nimi: LocalizedString,
    ): { taso: UnitArvio["taso"]; osaAlueet?: RaporttiOsaAlue[]; taydennysMerkinta?: boolean } => {
      if (!ytoArvio) return { taso: "ei_tunnistettu" };
      const ytoOsa = paatteleYtoOsa(nimi);
      if (!ytoOsa) {
        logger.warn(
          `[raportti][YTO] tuntematon yhteinen tutkinnon osa "${resolveLocalizedString(nimi, kieliLang, kieliLang)}" — ei osa-aluearviota`,
        );
        return { taso: "ei_tunnistettu" };
      }
      const osaAlueet = osaAlueetYtoOsalle(ytoArvio, ytoOsa);
      const taso = ytoOsanTaso(osaAlueet);
      // Tähti tarkoittaa "vastaa muuten, mutta osa tavoitteista täydennettävänä",
      // joten se on mielekäs vain täysin tunnistetulla tutkinnon osalla. Jos osa
      // osa-alueista jää tunnistamatta, tähti näkyy vain niillä osa-alueriveillä,
      // joita se koskee.
      const taydennysMerkinta =
        taso === "osaamista" && osaAlueet.some((osaAlue) => osaAlue.taydennysMerkinta === true);
      return { taso, osaAlueet, taydennysMerkinta };
    };

    type UnitArvio = {
      taso: "osaamista" | "jonkin_verran_osaamista" | "ei_tunnistettu";
      analyysi?: RaporttiUnitAnalyysi;
    };

    /**
     * Arvioi yhden tutkinnon osan osaamistason ja muodostaa analyysitekstin.
     *
     * Tutkinnon osien deduplikointi on `eperusteetService`-parserin vastuulla:
     * {@link pruneRakenneByOsaamisala} palauttaa rakennepuun, jossa kukin
     * tutkinnon osa esiintyy vain kerran (tyyppi C:n — esim. sote/taide —
     * osaamisalahaarojen toistot karsitaan jo parserissa). Siksi raporttinoodi
     * ei enää pidä omaa arviointivälimuistia saman osan toistuvien LLM-kutsujen
     * estämiseksi — vastuu on yhdessä paikassa (parserissa). Rinnakkaisten
     * LLM-kutsujen määrää rajoittaa edelleen semafori
     * ({@link LLM_MAX_CONCURRENCY}) ja porrastus ({@link throttleLLMStart}).
     */
    async function arvioiTasoJaAnalyysi(
      nimi: string,
      context: RakenneNodeLocalizedUnit,
    ): Promise<UnitArvio> {
      const stripHtml = (html: string) =>
        String(html || "")
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const limit = (s: string | null, max: number) => (s && s.length > max ? s.slice(0, max) : s);
      // Tutkinnon osan kentät tulevat LocalizedString-muodossa
      // getTutkintoDetailsLocalized-kutsusta — resolvoidaan haastattelun
      // alkuperäisellä kielellä LLM-prompttia varten.
      const osoLocalized = context?.ammattitaidonOsoittamistavat as
        | LocalizedString
        | null
        | undefined;
      const osoStr = resolveLocalizedString(osoLocalized, kieliLang, kieliLang);
      const oso = osoStr ? stripHtml(osoStr) : null;
      const kohdealueetLocalizedArr = Array.isArray(context?.ammattitaitovaatimustenKohdealueet)
        ? (context.ammattitaitovaatimustenKohdealueet as LocalizedString[])
        : [];
      const kohdealueetArr = kohdealueetLocalizedArr
        .map((ls) => resolveLocalizedString(ls, kieliLang, kieliLang))
        .filter((s) => s.length > 0);
      const kohdealueetStr = kohdealueetArr.length > 0 ? kohdealueetArr.join("; ") : null;
      const tutkinnonOsanTiedot = {
        tutkinnonOsa: {
          nimi,
          tutkinnonOsaId: context?.tutkinnonOsaId ?? null,
          laajuus: context?.laajuus ?? null,
        },
        ammattitaidonOsoittamistavat: limit(oso, 10000),
        ammattitaitovaatimustenKohdealueet: limit(kohdealueetStr, 10000),
      };
      const prompt = outdent`
          Arvioi opiskelijan osaaminen tutkinnon osaan "${nimi}" ja kirjoita lyhyt perustelu. Käytä kirjoitusmuotona kolmatta persoonaa.
          Opiskelijan profiili (JSON): ${JSON.stringify(OpiskelijaIlmanLupiaJaKortteja)}
          Vapaa-ajan osaaminen ja harrastukset (JSON): ${JSON.stringify(vapaaAikaJaHarrastukset)}
          Haastattelun keskusteluhistoria (JSON, siivottu, ilman hylättyjä viestejä): ${JSON.stringify(siivottuHistoria)}
          Tutkinnon osan tiedot (JSON): ${JSON.stringify(tutkinnonOsanTiedot)}

          Muodosta "analyysi" eriteltynä kolmeen kategoriaan: "tyokokemus", "opinnot" ja "harrastukset". Jokainen kategoria sisältää VAIN perustelun tekstin (ÄLÄ lisää kategorian otsikkoa tai etuliitettä):
          - Täytä kategoria VAIN, jos kyseiselle osa-alueelle löytyy perusteltu yhteys tämän nimenomaisen tutkinnon osan tietoihin. Muutoin jätä kategoria tyhjäksi merkkijonoksi.
          - "tyokokemus": arvioi jokaisen työkokemuskohdan todellinen merkitys tähän tutkinnon osaan huomioimalla sekä kesto että tuoreus. Pitkäkestoinen (vähintään ~1 vuosi) ja tuore kokemus on huomattavasti merkittävämpää kuin lyhyt tai vanha. Jos kokemus on sekä lyhytkestoinen (alle ~6 kk) että vanha (päättynyt yli ~10 vuotta sitten), älä huomioi sitä lainkaan, ellei yhteys ole poikkeuksellisen vahva ja konkreettinen. Lyhyt mutta tuore kokemus tai pitkä mutta vanha kokemus voidaan mainita tapauskohtaisesti, mutta selvästi pienemmällä painoarvolla kuin pitkä ja tuore kokemus.
          - "opinnot": arvioi jokaisen opintokohdan todellinen merkitys tähän tutkinnon osaan huomioimalla sekä laajuus että tuoreus. Laaja (tutkinto tai merkittävä opintokokonaisuus) ja tuore koulutus on huomattavasti merkittävämpää kuin lyhyt kurssi tai vanha opinto. Jos opinto on sekä suppea (yksittäinen lyhytkurssi) että vanha (suoritettu yli ~10 vuotta sitten), älä huomioi sitä lainkaan, ellei yhteys ole poikkeuksellisen vahva ja konkreettinen. Suppea mutta tuore opinto tai laaja mutta vanha opinto voidaan mainita tapauskohtaisesti, mutta selvästi pienemmällä painoarvolla kuin laaja ja tuore opinto.
          - "harrastukset": huomioi VAIN harrastukset, joissa on pitkäaikaista ja vakavaa/merkittävää panostusta; ohita lyhytaikaiset tai satunnaiset.
          - Hyödynnä "liittyyTutkintoon"-merkintää sekä opinnoissa että työkokemuksessa: priorisoi kohdat, joissa arvo on "liittyy", toissijaisesti "saattaa_liittya"; älä huomioi "ei_liity".
          - Perustele lyhyesti viittaamalla juuri tähän tutkinnon osaan liittyvään tekemiseen/osaamiseen.
          - Pyri vertaamaan havaittua osaamista tutkinnon osan ammattitaitovaatimuksiin ja ammattitaidon osoittamistapoihin; älä tee yli-tulkintoja tai päättele puuttuvaa tietoa.
          - Älä johda erityisosaamista pelkkien siirrettävien yleisten taitojen perusteella; vaadi suora kytkentä tämän tutkinnon osan ammattitaitovaatimuksiin tai ammattitaidon osoittamistapoihin.
          - Jos käyttäjä on eksplisiittisesti kertonut, ettei kokemusta ole tietyltä osa-alueelta, jätä kyseinen kategoria tyhjäksi.
          - Nimeä lyhyesti vähintään yksi tähän tutkinnon osaan kuuluva ammattitaitovaatimus tai ammattitaidon osoittamistapa, johon havainto kiinnittyy; muussa tapauksessa jätä kategoria tyhjäksi.
          - Älä pidä kortteja tai passeja (esimerkiksi hygieniapassi, anniskelupassi, työturvallisuuskortti, ajokortti) näyttönä siitä, että tämän tutkinnon osan ammattitaitovaatimukset täyttyvät; voit mainita ne vain taustatietona, mutta ne eivät saa vaikuttaa tason valintaan.
          - Pidä kunkin kategorian teksti lyhyenä (1–2 virkettä). Älä käytä luettelomerkkejä.

          Kielet: laadi jokainen kategoria ENSIN kielellä "${kieliPrompt}" ja KÄÄNNÄ se sen jälkeen muille pyydetyille kielille muuttamatta sisältöä tai merkitystä (älä arvioi uudelleen, vain käännä). Jokainen kategoria on objekti { "fi": "...", "sv": "...", "en": "..." }; tyhjä kategoria on { "fi": "", "sv": "", "en": "" }.
          ${kieliLisaohje.trimEnd()}

          Luokittelusääntö:
          - Palauta "osaamista" TAI "jonkin_verran_osaamista" TAI "ei_tunnistettu".
          - Palauta "ei_tunnistettu", jos et löydä selkeää ja konkreettista yhteyttä tämän tutkinnon osan tietoihin.
          - Palauta "jonkin_verran_osaamista" VAIN, jos vähintään yksi havainto on suora ja perusteltu liittymä (viittaa lyhyesti kyseiseen vaatimukseen tai osoittamistapaan analyysissä).
          - Jos löydät vain kortteihin tai passeihin liittyvää näyttöä ilman muuta konkreettista tekemistä tähän tutkinnon osaan liittyen, valitse "ei_tunnistettu".
          - "jonkin_verran_osaamista" EI RIITÄ, jos perustuu vain siirrettäviin yleisiin taitoihin tai analogioihin ilman suoraa näyttöä tästä tutkinnon osasta.
          - Palauta "osaamista" VAIN silloin kun osan ammattitaitovaatimukset täyttyvät kokonaisuudessaan tai lähes kokonaisuudessaan.
          - Jos olet epävarma tai perustelut jäävät yleisiksi, valitse "ei_tunnistettu".

          Palauta TÄSMÄLLEEN seuraava JSON-muoto ilman lisätekstiä tai koodiaidaksi merkittyä lohkoa:
          {"taso":"<osaamista|jonkin_verran_osaamista|ei_tunnistettu>","analyysi":{"tyokokemus":{"fi":"","sv":"","en":""},"opinnot":{"fi":"","sv":"","en":""},"harrastukset":{"fi":"","sv":"","en":""}}}
        `;
      // Rajoita rinnakkaisten LLM-kutsujen määrää (semafori) ja porrasta
      // aloitukset. Slotti pidetään varattuna koko kutsun ajan, jotta
      // lennossa olevien kutsujen määrä ei ylitä `LLM_MAX_CONCURRENCY`:ä.
      await acquireLLMSlot();
      let parsed: unknown;
      let callStartMs = 0;
      let callEndMs = 0;
      try {
        await throttleLLMStart();
        callStartMs = Date.now();
        parsed = await runLLMWithRetry({
          prompt,
          // Analyysi tuotetaan kolmella kielellä (tyokokemus/opinnot/harrastukset
          // × fi/sv/en), mikä kasvattaa "think"-mallin tuotosta merkittävästi.
          // Pidempi aikakatkaisu estää AbortErrorin, joka kaataisi koko raportin.
          timeoutMs: 45_000,
          responseType: "json",
          model: "think",
          tag: "raportti_unit_arvio",
        });
        callEndMs = Date.now();
      } finally {
        releaseLLMSlot();
      }
      // Kerää ajoitustiedot yhteenvetoa varten: viive = aika unit-vaiheen
      // alusta tämän kutsun varsinaiseen aloitukseen (semaforin ja porrastuksen
      // aiheuttama jonotus), kesto = LLM-kutsun kokonaiskesto uudelleenyrityksineen.
      unitTimings.push({
        nimi,
        viiveS: (callStartMs - unitPhaseStart) / 1000,
        kestoS: (callEndMs - callStartMs) / 1000,
      });
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        logger.error(
          "raportti: yksikköarvion LLM-vaihe epäonnistui: tyhjä tai virheellinen JSON-vastaus",
        );
        throw new Error("LLM step failed: raportti_unit_arvio");
      }

      const vastaus = parsed as { taso?: unknown; analyysi?: unknown };
      const rawTaso = String(vastaus?.taso || "").toLowerCase();
      const taso: "osaamista" | "jonkin_verran_osaamista" | "ei_tunnistettu" =
        rawTaso.includes("osaamista") && !rawTaso.includes("jonkin")
          ? "osaamista"
          : rawTaso.includes("jonkin")
            ? "jonkin_verran_osaamista"
            : "ei_tunnistettu";

      const rawAnalyysi = (vastaus?.analyysi ?? {}) as Record<string, unknown>;
      const analyysi: RaporttiUnitAnalyysi = {};
      const tyokokemusLs = toLocalizedString(rawAnalyysi.tyokokemus);
      const opinnotLs = toLocalizedString(rawAnalyysi.opinnot);
      const harrastuksetLs = toLocalizedString(rawAnalyysi.harrastukset);
      if (Object.keys(tyokokemusLs).length > 0) analyysi.tyokokemus = tyokokemusLs;
      if (Object.keys(opinnotLs).length > 0) analyysi.opinnot = opinnotLs;
      if (Object.keys(harrastuksetLs).length > 0) analyysi.harrastukset = harrastuksetLs;

      return {
        taso,
        analyysi: Object.keys(analyysi).length > 0 ? analyysi : undefined,
      };
    }

    async function mapNode(
      node: RakenneNodeLocalized | null | undefined,
      underCommonUnits: boolean,
    ): Promise<RaporttiOsaaminenKohta | null> {
      if (!node) return null;
      if (node.type === "unit") {
        // Tutkinnon osa: nimi säilyy LocalizedString-muodossa lopulliseen
        // raporttiin (PDF resolvoi sen valitulla kielellä).
        // LLM-promptiin (`arvioiTasoJaAnalyysi`) annetaan haastattelun
        // alkuperäisellä kielellä resolvoitu nimi.
        const nimiLocalized = (node.nimi as LocalizedString | null | undefined) ?? {};
        if (underCommonUnits) {
          const { taso, osaAlueet, taydennysMerkinta } = arvioiYtoYksikko(nimiLocalized);
          return {
            type: "unit",
            nimi: nimiLocalized,
            tutkinnonOsaId: node.tutkinnonOsaId ?? null,
            laajuus: node.laajuus ?? null,
            taso,
            ...(osaAlueet?.length ? { osaAlueet } : {}),
            ...(taydennysMerkinta ? { taydennysMerkinta } : {}),
          };
        }
        const nimiPrompt = resolveLocalizedString(nimiLocalized, kieliLang, kieliLang);
        const { taso, analyysi } = await arvioiTasoJaAnalyysi(nimiPrompt, node);
        return {
          type: "unit",
          nimi: nimiLocalized,
          tutkinnonOsaId: node.tutkinnonOsaId ?? null,
          laajuus: node.laajuus ?? null,
          taso,
          analyysi,
        };
      }
      if (node.type === "group") {
        const nimi = (node.nimi as LocalizedString | null | undefined) ?? null;
        const children = Array.isArray(node.osat) ? node.osat : [];
        const nextUnderCommon =
          underCommonUnits || ryhmaNimiMatchesTokens(nimi, YTO_RYHMA_NIMI_TOKENS);
        const mappedChildren = (
          await Promise.all(children.map((child) => mapNode(child, nextUnderCommon)))
        ).filter(Boolean) as RaporttiOsaaminenKohta[];
        return {
          type: "group",
          nimi,
          laajuusMin: typeof node.laajuusMin === "number" ? node.laajuusMin : null,
          laajuusMax: typeof node.laajuusMax === "number" ? node.laajuusMax : null,
          osat: mappedChildren,
        };
      }
      return null;
    }

    // Unit-arvioiden ajoitusten keruu. `unitPhaseStart` merkitsee hetken, jolloin
    // rakennepuun läpikäynti (ja LLM-kutsujen laukaisu) alkaa, jotta "viive"
    // kuvaa nimenomaan semaforin/porrastuksen aiheuttamaa jonotusta — ei
    // ePerusteet-haun tai pruning-vaiheen kestoa.
    const unitTimings: { nimi: string; viiveS: number; kestoS: number }[] = [];
    const unitPhaseStart = Date.now();
    // Yksi geneerinen aloitusrivi per raportti. Yksittäisten osien tiedot
    // (viive + kesto) tulostetaan koostettuna alla olevassa yhteenvedossa,
    // joten per-osa-lokitusta ei tarvita.
    logger.info(
      `[raportti][LLM][unit_arvio] Käynnistetään tutkinnon osien LLM-arviointi (enintään ${LLM_MAX_CONCURRENCY} rinnakkain)`,
    );
    const mapped = await mapNode(filteredRakenne, false);
    if (mapped) {
      rakenne = merkitseTunnistamattomatYtoRyhmat(mapped, (nimi) =>
        ryhmaNimiMatchesTokens(nimi, YTO_RYHMA_NIMI_TOKENS),
      );
    }

    // Kun kaikki LLM-pohjaiset unit-arviot ovat valmiit, tulosta yhteenveto:
    // kunkin osan viive aloituksesta ja kesto 0,1 s tarkkuudella, sekä
    // koko vaiheen kesto ja kestojen min/keskiarvo/max.
    if (unitTimings.length > 0) {
      const phaseDurationS = (Date.now() - unitPhaseStart) / 1000;
      const sorted = [...unitTimings].sort((a, b) => a.viiveS - b.viiveS);
      const kestot = sorted.map((t) => t.kestoS);
      const summaS = kestot.reduce((a, b) => a + b, 0);
      const keskiarvoS = summaS / kestot.length;
      const minS = Math.min(...kestot);
      const maxS = Math.max(...kestot);
      const rivit = sorted
        .map(
          (t, i) =>
            `  #${String(i + 1).padStart(3)}  viive ${t.viiveS.toFixed(1).padStart(6)} s | kesto ${t.kestoS.toFixed(1).padStart(6)} s | ${t.nimi}`,
        )
        .join("\n");
      logger.info(
        `[raportti][LLM][unit_arvio] yhteenveto: ${unitTimings.length} unit-arviota, ` +
          `vaiheen kokonaiskesto ${phaseDurationS.toFixed(1)} s ` +
          `(kesto min ${minS.toFixed(1)} s / ka ${keskiarvoS.toFixed(1)} s / max ${maxS.toFixed(1)} s)\n${rivit}`,
      );
    }
  } catch (e) {
    const msg = String((e as Error)?.message || "");

    if (msg.startsWith("LLM step failed:")) {
      throw e;
    }
    logger.error(`VIRHE: Tutkinnon rakenteen käsittely epäonnistui: ${msg}`);
  }

  const raporttiData: RaporttiData = {
    yhteenveto: yhteenvetoLocalized,
    aiempiOsaaminen: {
      opinnot,
      opinnotUlkomailla,
      luvatJaKortit,
      tyokokemus,
      vapaaAikaJaHarrastukset,
      // Kenttäkohtainen alkuperämetatieto raportin "Lähde: Oma opintopolku" -merkintää varten.
      kenttametatiedot: (
        opiskelija as { kenttametatiedot?: RaporttiData["aiempiOsaaminen"]["kenttametatiedot"] }
      )?.kenttametatiedot,
    },
    osaaminenSuhteessaTutkintoon: {
      ...(() => {
        try {
          if (!rakenne) return {};
          const counts = { osaamista: 0, jonkin_verran_osaamista: 0, ei_tunnistettu: 0 };
          const walk = (node: RaporttiOsaaminenKohta | undefined) => {
            if (!node) return;
            if (node.type === "unit") {
              const key = node.taso as "osaamista" | "jonkin_verran_osaamista" | "ei_tunnistettu";
              counts[key] += 1;
              return;
            }
            if (node.type === "group" && Array.isArray(node.osat)) {
              for (const child of node.osat) walk(child);
            }
          };
          walk(rakenne);
          const lukumaarat = {
            osaamista: counts.osaamista,
            jonkin_verran_osaamista: counts.jonkin_verran_osaamista,
            ei_tunnistettu: counts.ei_tunnistettu,
          } as const;
          return { lukumaarat };
        } catch (e) {
          logger.info("raportti: lukumäärien laskenta epäonnistui:", (e as Error)?.message);
          return {};
        }
      })(),
      rakenne,
      ...(ytoTiedot ? { yto: ytoTiedot } : {}),
    },
  };

  try {
    const threadId = String(state.threadId || "").trim();
    if (threadId) {
      const workYears = computeWorkExperienceYears(
        Array.isArray(opiskelija?.tyokokemus) ? opiskelija.tyokokemus : [],
      );

      const osaTulokset = keraaOsaTulokset(rakenne);

      const koulutuksetArr: OpiskelijaKoulutus[] = Array.isArray(opinnot?.koulutukset)
        ? opinnot.koulutukset
        : [];
      const ammatilliset = koulutuksetArr.filter(
        (k): k is AmmatillinenKoulutus => k.tyyppi === "ammatillinenKoulutus",
      );
      const lukiot = koulutuksetArr.filter((k): k is LukioKoulutus => k.tyyppi === "lukio");
      const korkeakoulut = koulutuksetArr.filter(
        (k): k is AmmattikorkeakouluKoulutus | YliopistoKoulutus =>
          k.tyyppi === "ammattikorkeakoulu" || k.tyyppi === "yliopisto",
      );

      const tutkintoTiedot: TutkintoTiedot = {
        peruskouluVuosi: opinnot?.perusKoulu?.valmistumisvuosi ?? null,
        ammatillinenVuosi: ammatilliset.find((k) => k.valmistui)?.valmistumisvuosi ?? null,
        ammatillinenKesken: ammatilliset.some((k) => !k.valmistui),
        lukioVuosi: lukiot.find((k) => k.valmistui)?.valmistumisvuosi ?? null,
        lukioKesken: lukiot.some((k) => !k.valmistui),
        korkeakouluVuosi: korkeakoulut.find((k) => k.valmistui)?.valmistumisvuosi ?? null,
        korkeakouluKesken: korkeakoulut.some((k) => !k.valmistui),
        ulkomaanOpinnot: opinnotUlkomailla?.suorittanut === true,
        muuOsaaminen: vapaaAikaJaHarrastukset.length > 0,
      };

      await kirjaaTilasto({
        threadId,
        tutkintoId: Number(state.tutkintoId || 0),
        profiiliId: state.profiiliId ?? null,
        tyokokemusVuodet: workYears,
        tulokset: osaTulokset,
        tutkintoTiedot,
      });

      // Valmis raportti (`raportit`-taulu) ja keskeneräisen istunnon poisto
      // hoidetaan `/api/internal/raportti` -reitillä, jolla on
      // omistajatieto ja täysi lokalisoitu RaporttiResponse (raportti_data).
    }
  } catch (e) {
    logger.warn("raportti: analytics/persist failed", e);
  }

  return {
    raportti: raporttiData,
  } satisfies Partial<typeof AgentinTila.Update>;
}
