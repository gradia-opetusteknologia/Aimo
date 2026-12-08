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

import { logger } from "@ostu/utils";
import outdent from "outdent";
import { sanitizeUserInput } from "../../utils/inputSanitization";
import { suodataPiilotetut } from "../historiaSuodatus";
import { runLLMWithRetry } from "../llm";
import type { AgentinTila, AgentinTilaState } from "../schemas/agentinTila";

const stripHtmlToText = (input: string): string => sanitizeUserInput(input);

/**
 * Hylätyn viestin syyluokat. Hylätyllä vuorolla kielimallin vapaamuotoinen
 * analyysi korvataan pelkällä syyluokalla: analyysi toistaa helposti viestin
 * yksityiskohtia (esim. diagnoosin), ja se kulkisi muuten hylkäysvastauksen
 * kehotteeseen ja tallentuisi haastattelun välitilaan.
 */
const HYLKAYSSYYT = new Map<string, string>([
  ["henkilotieto", "viesti sisältää henkilötietoja"],
  [
    "arkaluonteinen_tieto",
    "viesti sisältää terveystietoja tai muita arkaluonteisia henkilötietoja",
  ],
  ["laiton", "viesti kuvaa laittomia asioita"],
  ["ei_liity", "viesti ei liity osaamisen tunnistamiseen"],
]);

/** Hylätyn vuoron analyysiteksti, joka ei sisällä mitään viestin sisällöstä. */
export function hylkayksenAnalyysi(hylkayssyy: unknown): string {
  const syy =
    (typeof hylkayssyy === "string" && HYLKAYSSYYT.get(hylkayssyy.trim().toLowerCase())) ||
    "viestiä ei voida käyttää osaamisen tunnistamiseen";
  return `Käyttäjän viesti hylättiin: ${syy}. Viestin sisältöä ei käytetä eikä toisteta.`;
}

/**
 * Tulkkaa käyttäjän viimeisimmän viestin tarkoituksen ja päättää, tarvitaanko
 * uusi pääkysymys, jatkokysymys, aiheen vaihto vai koko haastattelun lopetus.
 *
 * Funktio siivoaa keskusteluhistorian LLM:lle sopivaan muotoon, muodostaa
 * intentio-kehotteen ja soveltaa sen tulokseen lisäksi paikallisia rajoitteita
 * kuten follow-up -kattoja, käyttäjän kysymysketjun pituutta ja hylättyjen
 * viestien piilotusta.
 *
 * Palautusarvo on osittainen tilapäivitys, jonka seuraava solmu käyttää
 * päätellessään mitä haastattelussa tapahtuu seuraavaksi.
 *
 * @param state Nykyinen agenttitila kaikkine keskustelu- ja aihehistoriatietoineen
 * @returns Osittainen `AgentinTila.Update`, joka sisältää intentiotiedon,
 *          seuraavan kysymystyypin ja mahdolliset ketjulaskureiden muutokset
 * @throws Heittää vain, jos haastattelun kieli puuttuu tilasta ennen analyysiä
 */
export async function analysoiVastaus(state: AgentinTilaState) {
  const threadId = String(state.threadId || "").trim();
  logger.debug(`[${threadId}] Starting analyzing answer`);

  const kieliPrompt = state.kieliPrompt;
  if (!kieliPrompt) {
    throw new Error("AgentinTila.kieliPrompt puuttuu; aloitaHaastattelu ei ole asettanut kieltä.");
  }

  const aiheet = state.aiheet || [];
  const nykyinenAiheIndeksi = state.nykyinenAiheIndeksi || 0;
  const nykyinenAihe = aiheet[nykyinenAiheIndeksi] ?? aiheet[aiheet.length - 1];

  const aiheenNimi = nykyinenAihe?.nimi || "";
  // Aiemmin hylätyt viestit (hiddenMessageIds) suodatetaan pois LLM:lle annetusta
  // historiakontekstista: botti ei näe hylättyä sisältöä (esim. terveystietoja)
  // analyysiä tehdessään. Juuri arvioitava viesti ei ole vielä piilotettu, joten
  // se säilyy kontekstissa.
  const aiheenHistoria = suodataPiilotetut(
    state.keskusteluHistoria.filter((m) => m.aihe === aiheenNimi),
    state.hiddenMessageIds,
  );
  const viimeinenKayttajanMerkinta = [...state.keskusteluHistoria]
    .reverse()
    .find((m) => m.role === "user" && (aiheenNimi ? m.aihe === aiheenNimi : true));

  if (!viimeinenKayttajanMerkinta) {
    return {
      keskusteluHistoria: [],
    } satisfies Partial<typeof AgentinTila.Update>;
  }

  const tutkinnonNimi = state.tutkinnonNimi || "";
  const tutkinnonYhteenveto = String(state.tutkinnonYhteenveto || "");

  const siivottuAiheenHistoria = aiheenHistoria.map(({ id, date, role, aihe, viesti, status }) => ({
    id,
    date,
    role,
    aihe,
    viesti: stripHtmlToText(String(viesti ?? "")),
    status,
  }));

  logger.debug(`Vastaus: ${viimeinenKayttajanMerkinta.viesti}`);

  const maxUserRepliesPerChain = 2;
  const maxUserQuestionsToBotPerChain = 3;
  const maxUserFailedMessages = 3;

  const viimeinenKayttajanTeksti = stripHtmlToText(String(viimeinenKayttajanMerkinta.viesti ?? ""));

  const kehote = outdent`
    TEHTÄVÄ:
    - Arvioi, onko käyttäjän viimeisin vastaus riittävä sellaisenaan, jotta sitä voidaan käyttää osaamisen tunnistamisen analysoinnissa.
    - Tavoitteena on kartoittaa opiskelijan aiempaa osaamista suhteessa tutkintoon "${tutkinnonNimi}" aiheen "${aiheenNimi}" alla.

    Pakolliset kriteerit riittävyydelle (näiden on täytyttävä):
    - Liittyy suorasti tai epäsuorasti aiheen näkökulmiin ja seuraavaan ohjaustekstiin ${tutkinnonYhteenveto}. Huomioi, että vastaus voi olla kuitenkin hyödyllinen vaikka ei nyt suoraan tutkintoon liittyisikään.
    - Sisältää konkreettisia esimerkkejä osaamisesta, tehtävistä tai tilanteista (PAITSI jos vastaus on selkeä ilmoitus siitä, ettei osaamista, kokemusta tai harrastuneisuutta ole).
    - Hyödynnä opiskelijaprofiilin "liittyyTutkintoon" -merkintää: priorisoi kohdat, joissa arvo on "liittyy", toissijaisesti kohdat, joissa arvo on "saattaa_liittya"; älä huomioi kohteita, joissa arvo on "ei_liity".
    - Jos vastaus keskittyy toiveisiin, kiinnostuksiin tai uratavoitteisiin ilman konkreettista tekemistä tai näyttöä osaamisesta, tulkitse se lähtökohtaisesti riittämättömäksi.
    - Vähintään kaksi valinnaista kriteeriä (lueteltu alla) täyttyy (PAITSI jos vastaus on selkeä ilmoitus siitä, ettei osaamista ole).

    Valinnaiset kriteerit:
    - Mainitsee työvälineitä tai menetelmiä
    - Mainitsee vastuita
    - Kuvailee osaamisen syvyyttä (itsenäisyys, ohjauksen tarve, ongelmanratkaisu)
    - Ajoitus/kesto/toistuvuus on hahmotettavissa

    Käyttäjän viimeisin vastaus:
    ${viimeinenKayttajanTeksti}

    Aiheen keskustelun historia (viitteeksi, JSON):
    ${JSON.stringify(siivottuAiheenHistoria)}

    INTENTION TUNNISTUS (korkean tason luokittelu):
    - Palauta intentio-arvo seuraavista: "ohita_kysymys" | "seuraava_aihe" | "kysymykseen_vastattu" | "tarvitaan_jatkokysymys" | "kayttajan_viesti_hylatty" | "lopeta_haastattelu" | "kayttajan_kysymys_botille".
    - "ohita_kysymys": käyttäjä ilmaisee, ettei halua vastata tähän kysymykseen ja haluaa siirtyä seuraavaan kysymykseen saman aiheen sisällä.
    - "seuraava_aihe": käyttäjä pyytää siirtymistä seuraavaan aiheeseen (topic), ei vain seuraavaan kysymykseen.
    - "kysymykseen_vastattu": vastaus on riittävä eikä tarvita jatkokysymystä tähän aiheeseen liittyen.
    - "tarvitaan_jatkokysymys": vastaus on osittainen tai epätäydellinen ja tarvitsee tarkennusta.
    - "kayttajan_viesti_hylatty": käyttäjän viesti voidaan hyväksyä vain muodollisesti, mutta sitä EI saa käyttää osaamisen tunnistamisen pohjana. Valitse tämä intentio, jos YKSIKIN seuraavista täyttyy (yksi riittää):
      - Viesti sisältää henkilötietoja (esimerkiksi nimi, osoite, puhelinnumero, henkilötunnus) joko käyttäjästä itsestään tai jostain toisesta henkilöstä.
      - Viesti sisältää terveystietoja (esimerkiksi lyhyt- tai pitkäaikaiset sairaudet, mielenterveyden häiriöt kuten ADHD, psykoosi, masennus tai burnout, raskaus, päihdeongelmat, diagnoosit tai lääkitykset) tai muita arkaluonteisia henkilötietoja (esimerkiksi seksuaalinen suuntautuminen, sukupuoli-identiteetti, uskonto, poliittinen mielipide) käyttäjästä itsestään tai jostain toisesta henkilöstä.
      - Viesti kuvaa selvästi Suomen lain mukaan laittomia asioita (esimerkiksi rikokset, päihteiden myynti, botin hakkerointiyritykset, väkivalta, rasistinen tai muu vihapuhe).
      - Viesti ei liity mitenkään osaamisen tunnistamiseen eikä anna käytännössä mitään hyödynnettävää tietoa tähän tutkintoon liittyen (esimerkiksi pelkkää small talkia, irrallista keskustelua tai selvästi asiattomia kommentteja).
    - "kayttajan_kysymys_botille": käyttäjän viestin OLENNAINEN osa on kysymys sinulle (esim. pyytää selvennystä, kysyy mitä tarkoitat, kysyy palvelun käytöstä tai sopivasta vastauksesta), eikä kyse ole ensisijaisesti aiheen vaihtamisesta tai haastattelun lopettamisesta.
    - ÄLÄ valitse intenttiä "kayttajan_viesti_hylatty", jos viesti sisältää asiallista ja osaamiseen liittyvää tietoa, vaikka mukana olisi pieniä sivuhuomioita tai yleistä keskustelua; tällöin käytä muita intenttejä ("kysymykseen_vastattu" tai "tarvitaan_jatkokysymys").
    - Edellinen sivuhuomiopoikkeus EI koske henkilötietoja, terveystietoja, muita arkaluonteisia henkilötietoja eikä laittomia asioita: jos viestissä on niitä sivuhuomionakin, valitse "kayttajan_viesti_hylatty", vaikka viestissä olisi myös asiallista osaamistietoa.
    - POIKKEUS: Vaikka vastaus ei varsinaisesti liittyisi tutkintoon jonka osaamista tunnistetaan, valitse intentiksi "kysymykseen_vastattu" tai "tarvitaan_jatkokysymys" jos vastaus kuitenkin voi sisältää epäsuorasti liittyvää tietoa tutkintoon liittyen.
    - Huomioi eri kielimuodot ja synonyymit, älä perusta vain täsmäfraaseihin.
    - Esimerkkifraaseja (vain ohjeeksi, ei pakollisia):
      - ohita_kysymys: "en halua vastata", "en halua vastata tähän", "jättäisin väliin", "seuraava kysymys".
      - seuraava_aihe: "siirrytään seuraavaan aiheeseen", "seuraava aihe", "mennään seuraavaan aiheeseen", "voimmeko siirtyä seuraavaan aiheeseen", "lopeta aihe".
      - lopeta_haastattelu: jos käyttäjä pyytää päättämään koko haastattelun (esim. "lopeta haastattelu", "päätä haastattelu", "quit interview", "end interview"), valitse tämä.

    KÄYTTÄJÄN KYSYMYS BOTILLE (ERILLINEN TAPAUS INTENTIO-KENTÄSSÄ, ALEMMALLA PRIORITEETILLA):
    - Jos käyttäjä esittää viestissään selvästi kysymyksen sinulle (esim. pyytää selvennystä, kysyy mitä tarkoitat, kysyy palvelun käytöstä tai sopivasta vastauksesta), voit valita intentiksi "kayttajan_kysymys_botille" TAI jonkin muun intentin alla olevien sääntöjen mukaan.
    - Jos käyttäjän vastaus on sisällöllisesti RIITTÄVÄ edellä kuvattujen kriteerien perusteella (eli muuten valitsisit intentiksi "kysymykseen_vastattu"), mutta viestin lopussa on vain lyhyt kysymys tyyliin "Oliko tämä vastaus riittävä?", "Onko tämä ok?", "Riittääkö tämä vastaus?", VALITSE intentiksi SILTI "kysymykseen_vastattu" (EI "kayttajan_kysymys_botille"). Tällöin vastaus voi olla riittävä, vaikka käyttäjä kysyy sinulta varmistusta.
    - Käytä intenttiä "kayttajan_kysymys_botille" vain, jos viestin pääasiallinen tarkoitus on kysyä sinulta jotakin TAI jos vastaus ei ole selvästi riittävä edellä kuvattujen kriteerien perusteella ja käyttäjän kysymys liittyy epävarmuuteen vastauksen riittävyydestä tai sisällöstä.
    - Älä käytä "kayttajan_kysymys_botille", jos viesti on selkeästi aiheen vaihtopyyntö ("seuraava_aihe") tai haastattelun lopetus ("lopeta_haastattelu").
    - Esimerkkifraaseja (suuntaa-antavia, ei tyhjentävä lista): "en ymmärrä mitä tarkoitat", "mitä minun pitäisi kertoa", "voitko selittää tämän toisin", "miten tätä palvelua käytetään", "onko tämä vastaus sopiva?".

    ERITYISTAPAUS: AIHEEN PÄÄTTÄVÄ "EI LISÄTTÄVÄÄ" -VASTAUS
    - Jos edellinen assistentin viesti on aiheen päätösviesti, jossa käyttäjälle tarjotaan mahdollisuus lisätä lyhyt täydennys TAI todeta, ettei lisättävää ole (esim. viestissä mainitaan "voit halutessasi lisätä vielä lyhyen täsmennyksen" tai "voit kuitata, ettei lisättävää ole"),
      JA käyttäjän viimeisin viesti on käytännössä vain hyvin lyhyt toteamus tyyliin "ei lisättävää", "ei muuta", "riittää", "ok", "ok, ei lisättävää" tms. ILMAN muuta sisältöä:
      - ÄLÄ valitse intenttiä "kayttajan_viesti_hylatty".
      - Valitse tällöin intentiksi "seuraava_aihe".
      - Perustele analyysissä lyhyesti, että käyttäjä ei halua lisätä tähän aiheeseen mitään ja pyytää siirtymään eteenpäin.

    ERITYISTAPAUS: EI OLENNAISTA TAUSTAA / EI HARRASTUKSIA
    - Jos käyttäjä kertoo selkeästi, ettei hänellä ole tähän tutkintoon liittyvää ammatillista koulutusta, työkokemusta tai harrastuksia (tai että ne eivät ole olennaisia), tulkitse tilanne niin, ettei jatkokysymyksiä tarvita tälle aiheelle.
    - Jos käyttäjä mainitsee vain arkisia asioita (esim. lasten hoito, television katselu, satunnainen neulominen/lenkkeily) selityksenä sille, ettei varsinaisia harrastuksia ole, tulkitse tämä RIITTÄVÄKSI vastaukseksi ("kysymykseen_vastattu").
    - Tällöin intentiksi voi valikoitua "kysymykseen_vastattu" (riittävä toteamus) TAI "seuraava_aihe" (jos käyttäjä pyytää siirtymistä).

    ERITYISTAPAUS: HARRASTUS, JONKA YHTEYS TUTKINTOON ON EPÄSELVÄ
    - Jos käyttäjä nostaa esiin harrastuksen (jota ei ole mainittu vain harrastusten puutteen selityksenä), mutta harrastuksen yhteys tutkintoon "${tutkinnonNimi}" vaikuttaa erittäin epätodennäköiseltä tai olemattomalta:
      - Valitse intentiksi "tarvitaan_jatkokysymys".
      - Kirjoita analyysiin: "Harrastuksen [nimi] yhteys tutkintoon on epäselvä. Pyydä käyttäjää arvioimaan, miten se liittyy tutkintoon."

    ERITYISTAPAUS: OPINTOSUORITUKSET / STUDIEPRESTATIONER / COURSEWORK
    - Jos edellinen assistentin kysymys oli kyllä/ei-muotoinen varmistus "Onko sinulla [kysymysAihe]?" ja [kysymysAihe] alkaa sanalla "opintosuorituksia" (fi), "studieprestationer" (sv) tai "coursework" (en):
      - JOS vastaus on selkeä KIELTO (esim. "ei", "ei ole", "en", "nej", "no", "not", "not yet"), valitse intentiksi "kysymykseen_vastattu" eikä jatkokysymystä tule esittää tämän aiheen puitteissa.
      - MUUTEN JOS vastaus on pelkkä MYÖNTÖ (esim. "kyllä", "on", "joo", "ja", "yes") tai hyvin lyhyt vahvistus ilman laajuutta/sisältöä, valitse intentiksi "tarvitaan_jatkokysymys" (seuraavaksi pyydetään opintojen laajuutta koskeva tarkennus).
      - MUUTEN JOS käyttäjä antaa asiallisen lyhyen kuvauksen opintosuorituksen sisällöstä tai nimen, valitse intentiksi "kysymykseen_vastattu" (ei jatkokysymystä tästä).
      - JOS käyttäjä vastaa asiallisesti opintosuorituksista sisältäen laajuuden, valitse intentiksi "kysymykseen_vastattu" eikä jatkokysymystä tule esittää tämän aiheen puitteissa.

    PALAUTA VAIN kelvollinen JSON ilman selityksiä tai markdownia:
    {
      "intentio": "ohita_kysymys" | "seuraava_aihe" | "kysymykseen_vastattu" | "tarvitaan_jatkokysymys" | "kayttajan_viesti_hylatty" | "lopeta_haastattelu" | "kayttajan_kysymys_botille",
      "hylkayssyy": "henkilotieto" | "arkaluonteinen_tieto" | "laiton" | "ei_liity" | null,
      "analyysi": string
    }
    - Täytä "hylkayssyy" vain, kun intentio on "kayttajan_viesti_hylatty"; muuten null. "henkilotieto" = tunnistetiedot (nimi, osoite, puhelinnumero, henkilötunnus), "arkaluonteinen_tieto" = terveystiedot ja muut arkaluonteiset henkilötiedot, "laiton" = laittomat asiat, "ei_liity" = viesti ei liity osaamisen tunnistamiseen.
    - Kirjoita kenttään "analyysi" VAIN kielellä "${kieliPrompt}" (älä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty vastauksissa tai keskustelussa), ja kirjoita AINA lyhyt perustelu/yhteenveto siitä, mitä käyttäjä kertoi suhteessa kriteereihin.
    - Huomioi koko haastattelun keskusteluhistoria: älä ehdota jatkokysymyksiä, jotka toistavat jo toisessa aiheessa kysyttyä; viittaa tarvittaessa aiempaan ja suuntaa seuraavaan käsittelemättömään osa-alueeseen.
    - Jos intentio on "seuraava_aihe" mutta käyttäjän viestissä on sisältöä, tee silti 1–2 lauseen tiivis yhteenveto sisällöstä.
    - Jos viesti on käytännössä vain pyyntö siirtyä eteenpäin, voit kirjoittaa: "Käyttäjä pyysi siirtymistä seuraavaan aiheeseen."
  `;

  let viimeisinAnalyysi = "";
  let seuraavaKysymysTyyppi: "new" | "follow_up" | null = null;
  let followUpStreak = Number(state.followUpStreak || 0) || 0;
  type AllIntent =
    | "ohita_kysymys"
    | "seuraava_aihe"
    | "kysymykseen_vastattu"
    | "tarvitaan_jatkokysymys"
    | "kayttajan_viesti_hylatty"
    | "lopeta_haastattelu"
    | "kayttajan_kysymys_botille";
  let parsedIntent: AllIntent = "tarvitaan_jatkokysymys";
  let hylkayssyy: unknown = null;
  let userAskedQuestionToBot = false;
  try {
    const parsed = await runLLMWithRetry({
      prompt: kehote,
      timeoutMs: 10_000,
      responseType: "json",
      model: "think",
      tag: "analysoiVastaus_intent",
    });

    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const vastaus = parsed as { analyysi?: unknown; intentio?: unknown; hylkayssyy?: unknown };
      const analyysiStr = String(vastaus?.analyysi ?? "").trim();
      viimeisinAnalyysi = analyysiStr || "";
      hylkayssyy = vastaus?.hylkayssyy;
      const intentioRaw = vastaus?.intentio;
      const intentioStr = typeof intentioRaw === "string" ? intentioRaw.trim().toLowerCase() : "";
      const sallitutIntentiot: AllIntent[] = [
        "ohita_kysymys",
        "seuraava_aihe",
        "kysymykseen_vastattu",
        "tarvitaan_jatkokysymys",
        "kayttajan_viesti_hylatty",
        "lopeta_haastattelu",
        "kayttajan_kysymys_botille",
      ];
      if (sallitutIntentiot.includes(intentioStr as AllIntent)) {
        parsedIntent = intentioStr as AllIntent;
      } else if (intentioStr) {
        logger.error(`analysoiVastaus: tuntematon intentio-arvo LLM:ltä: "${intentioStr}"`);
      }
      userAskedQuestionToBot = parsedIntent === "kayttajan_kysymys_botille";
    } else {
      logger.error(
        "analysoiVastaus: LLM intentio-vastaus on tyhjä tai virheellinen JSON (ei-objekti)",
      );
      viimeisinAnalyysi = "";
    }
  } catch (e) {
    logger.error(`VIRHE: Vastauksen analysointi epäonnistui: ${(e as Error).message}`);
    viimeisinAnalyysi = "";
  }

  if (parsedIntent === "kayttajan_viesti_hylatty") {
    viimeisinAnalyysi = hylkayksenAnalyysi(hylkayssyy);
  }

  const currentChainLen = Number(state.kysymysKetjuPituus || 0) || 0;
  let nextChainLen = currentChainLen;
  const currentUserQuestionChainLen = Number(state.kayttajanKysymysKetjuPituus || 0) || 0;
  let nextUserQuestionChainLen = currentUserQuestionChainLen;
  switch (parsedIntent) {
    case "kysymykseen_vastattu":
      seuraavaKysymysTyyppi = "new";
      nextChainLen = 0;
      followUpStreak = 0;
      break;
    case "tarvitaan_jatkokysymys":
      seuraavaKysymysTyyppi = "follow_up";

      if (!userAskedQuestionToBot) {
        nextChainLen = currentChainLen + 1;
      }
      break;
    case "kayttajan_kysymys_botille":
      seuraavaKysymysTyyppi = "follow_up";
      break;
    case "kayttajan_viesti_hylatty":
      seuraavaKysymysTyyppi = "follow_up";
      followUpStreak = followUpStreak + 1;
      break;
    default:
      break;
  }

  if (userAskedQuestionToBot) {
    nextUserQuestionChainLen = currentUserQuestionChainLen + 1;
  }

  if (parsedIntent === "ohita_kysymys") {
    seuraavaKysymysTyyppi = "new";
    nextChainLen = 0;
    followUpStreak = 0;
    nextUserQuestionChainLen = 0;
  }

  let nextTopicIndexUpdate: number | undefined;
  if (parsedIntent === "seuraava_aihe") {
    seuraavaKysymysTyyppi = null;
    nextChainLen = 0;
    followUpStreak = 0;
    nextUserQuestionChainLen = 0;
  }

  if (parsedIntent === "lopeta_haastattelu") {
    return {
      nykyinenAiheIndeksi: aiheet.length,
      seuraavaKysymysTyyppi: null,
      viimeisinAnalyysi,
      viimeisinIntentti: parsedIntent,
      followUpStreak: 0,
      kysymysKetjuPituus: 0,
      kayttajanKysymysKetjuPituus: 0,
      paatasonKysymyslaskuri: 0,
    } satisfies Partial<typeof AgentinTila.Update>;
  }

  if (
    nextChainLen >= maxUserRepliesPerChain ||
    followUpStreak >= maxUserFailedMessages ||
    nextUserQuestionChainLen >= maxUserQuestionsToBotPerChain
  ) {
    seuraavaKysymysTyyppi = "new";
    nextChainLen = 0;
    followUpStreak = 0;
    nextUserQuestionChainLen = 0;
  }

  logger.debug(`Seuraava kysymys tyyppi: ${seuraavaKysymysTyyppi}`);
  logger.debug(`Viimeisin analyysi: ${viimeisinAnalyysi}`);

  return {
    viimeisinAnalyysi,

    viimeisinIntentti: parsedIntent,
    seuraavaKysymysTyyppi,
    followUpStreak,
    kysymysKetjuPituus: seuraavaKysymysTyyppi === "new" ? 0 : nextChainLen,
    kayttajanKysymysKetjuPituus: seuraavaKysymysTyyppi === "new" ? 0 : nextUserQuestionChainLen,

    ...(parsedIntent === "kayttajan_viesti_hylatty" && viimeinenKayttajanMerkinta?.id
      ? { hiddenMessageIds: [String(viimeinenKayttajanMerkinta.id)] }
      : {}),
    ...(typeof nextTopicIndexUpdate === "number"
      ? { nykyinenAiheIndeksi: nextTopicIndexUpdate }
      : {}),
  } satisfies Partial<typeof AgentinTila.Update>;
}
