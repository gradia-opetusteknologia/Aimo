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

import type { AmmatillinenKoulutus, AmmattikorkeakouluKoulutus, MuuKoulutus } from "@ostu/models";
import { resolveLocalizedString } from "@ostu/models";
import { logger } from "@ostu/utils";
import outdent from "outdent";
import { kirjaaHaastatteluAloitettu } from "../../services/analyticsService";
import type { Lang } from "../../services/eperusteetService";
import { EperusteetService, pruneRakenneByOsaamisala } from "../../services/eperusteetService";
import { tallennaSuunnitelma } from "../../services/interviewsService";
import { runLLMWithRetry } from "../llm";
import type {
  AgentinTila,
  AgentinTilaState,
  Aihe,
  OpiskelijaKoulutus,
  OpiskelijaProfiili,
  OpiskelijaTyokokemus,
} from "../schemas/agentinTila";

/** `getTutkintoDetails`-vastauksen kentät, joita suunnitelma käyttää. */
type TutkintoDetailsSuunnitelmaan = {
  nimi?: string;
  suorittaneenOsaaminen?: unknown;
  tyotehtavatJoissaVoiToimia?: unknown;
  rakenne?: { type: string; [k: string]: unknown } | null;
  [k: string]: unknown;
};

const aihePohjat: Record<Lang, Aihe[]> = {
  fi: [
    {
      key: "opinnot",
      nimi: "Opinnot",
      kuvaus:
        "Tässä aiheessa kartoitetaan opiskelijan aiempi koulutustausta, suoritetut tutkinnot ja keskeiset opintokokonaisuudet. Keskustelussa keskitytään OPPIMISEEN ja opittujen asioiden ymmärtämiseen: millaista osaamista opinnot ovat kehittäneet teoreettisesti ja käytännössä. Tavoitteena on tunnistaa koulutuksen tuoma tietopohja ja menetelmien hallinta. Tärkeää: Jos opintoihin sisältyy työssäoppimista/harjoittelua, käsittele se tässä vain oppimisen näkökulmasta (mitä opittiin), älä työsuorituksena (vastuut, rutiinit), jotta vältetään päällekkäisyys Työkokemus-osion kanssa.",
      kysymysAiheita: [],
      painotus: 0,
    },
    {
      key: "tyokokemus",
      nimi: "Työkokemus",
      kuvaus:
        "Tässä aiheessa kuvataan opiskelijan työ- ja harjoittelukokemus: keskeiset tehtävät, vastuut, osaamiset ja saavutukset. Painopiste on TYÖN TEKEMISESSÄ, vastuunkannossa, rutiineissa, itsenäisyydessä ja työyhteisössä toimimisessa. Tavoitteena on tunnistaa ammattitaitoinen toiminta ja soveltaminen käytännön työtilanteissa. Erota tämä Opinnot-osiosta keskittymällä suoritukseen ja tuloksiin, ei pelkkään uuden oppimiseen.",
      kysymysAiheita: [],
      painotus: 0,
    },
    {
      key: "harrastukset",
      nimi: "Harrastukset",
      kuvaus:
        "Tässä aiheessa tarkastellaan harrastuksia, vapaaehtoistoimintaa ja muuta vapaa-ajan tekemistä, jotka ovat kehittäneet osaamista. Toisin kuin Koulutus ja Työkokemus, harrastuksia ei tunnisteta etukäteen järjestelmästä, vaan ne selvitetään haastattelemalla käyttäjää. Keskustelussa huomioidaan itseohjautuvuus, pitkäjänteisyys, yhteisötaidot, luovuus ja käytännön tekeminen. Tavoitteena on tunnistaa harrastuksista kertyvä osaaminen ja sen hyödyllisyys tutkinnon tavoitteiden saavuttamisessa.",
      kysymysAiheita: [],
      painotus: 0,
    },
  ],
  sv: [
    {
      key: "opinnot",
      nimi: "Studier",
      kuvaus:
        "I det här temat kartläggs den studerandes tidigare utbildningsbakgrund, avlagda examina och centrala studiehelheter. Samtalet förtydligar vilken kompetens studierna har utvecklat och hur den har visat sig i praktiken (t.ex. uppgifter, verktyg, projekt, ansvar). Dessutom utreds vilka inlärningssätt och -miljöer som har stött utvecklingen av kompetens. Målet är att identifiera den grund som utbildningen ger i förhållande till den sökta examen. Arbetslivserfarenhet eller hobbyer behandlas inte här.",
      kysymysAiheita: [],
      painotus: 0,
    },
    {
      key: "tyokokemus",
      nimi: "Arbetserfarenhet",
      kuvaus:
        "I det här temat beskrivs den studerandes arbets- och praktikerfarenhet: centrala uppgifter, ansvar, kompetenser och prestationer. Samtalet lyfter fram arbetssituationer där kompetensen konkretiserats samt använda arbetsredskap, metoder och samarbetsförmåga. Målet är att identifiera överförbar kompetens och hur den kopplar till den sökta examenens centrala delområden.",
      kysymysAiheita: [],
      painotus: 0,
    },
    {
      key: "harrastukset",
      nimi: "Hobbyer",
      kuvaus:
        "I det här temat granskas hobbyer, frivilligverksamhet och annat fritidsengagemang som har utvecklat kompetens. Till skillnad från Studier och Arbetserfarenhet identifieras hobbyer inte i förväg i systemet, utan utreds genom intervju. Samtalet uppmärksammar självledarskap, uthållighet, sociala förmågor, kreativitet och praktiskt görande. Målet är att identifiera den kompetens som uppstår via hobbyer och dess nytta för att nå examenens mål.",
      kysymysAiheita: [],
      painotus: 0,
    },
  ],
  en: [
    {
      key: "opinnot",
      nimi: "Studies",
      kuvaus:
        "In this topic, we map the learner’s prior educational background, completed qualifications and key study modules. The discussion clarifies which competences the studies have developed and how they have been shown in practice (e.g., tasks, tools, projects, responsibilities). We also examine which learning methods and environments have supported the development of competence. The goal is to identify the foundation provided by education in relation to the target qualification. Work experience or hobbies are not covered here.",
      kysymysAiheita: [],
      painotus: 0,
    },
    {
      key: "tyokokemus",
      nimi: "Work Experience",
      kuvaus:
        "This topic describes the learner’s work and internship experience: key tasks, responsibilities, competences and achievements. The discussion highlights work situations where competence has been demonstrated, as well as the tools, methods and collaboration skills used. The aim is to identify transferable skills and how they connect to the core areas of the target qualification.",
      kysymysAiheita: [],
      painotus: 0,
    },
    {
      key: "harrastukset",
      nimi: "Hobbies",
      kuvaus:
        "This topic examines hobbies, volunteering and other leisure activities that have developed competence. Unlike Studies and Work experience, hobbies are not pre-identified by the system; they are explored through interviewing the user. The discussion considers self-direction, perseverance, social skills, creativity and hands-on doing. The aim is to identify the competence gained from hobbies and its usefulness for achieving the qualification’s goals.",
      kysymysAiheita: [],
      painotus: 0,
    },
  ],
};

export async function suunnitelma(state: AgentinTilaState) {
  const threadId = String(state.threadId || "").trim();
  logger.info(`[${threadId}] Aloitetaan haastattelusuunnitelma`);

  const rawLang = state.kieli;
  const kieliPrompt = state.kieliPrompt;
  if (!rawLang || !kieliPrompt) {
    throw new Error(
      "AgentinTila.kieli/kieliPrompt puuttuu; aloitaHaastattelu ei ole asettanut kieltä.",
    );
  }
  const kieliLang = rawLang as Lang;
  // Lukupolku ajetaan profiilin tunnisteella (profiili ratkaisee tutkinnon +
  // TOTSU + osaamisala-/osa-/nimikevalinnat). `tutkintoId` säilyy analytiikkaa
  // varten, mutta sitä ei käytetä konfiguraation hakuun.
  const profiiliIdStr = String(state.profiiliId ?? state.tutkintoId);

  let tutkinnonNimi = "";
  let tutkintoDetails: TutkintoDetailsSuunnitelmaan | null = null;
  let osaamisalaNimi = "";
  let osaamisalaTutkintonimike = "";
  let osaamisalaVaihtoehdot: string[] = [];
  let tutkinnonSuorittaneenOsaaminen = "";
  let tutkinnonTyotehtavat = "";
  const osaamisalaKoodiState = state.osaamisalaKoodi as string | null | undefined;
  const osaamisalaKoodi: string | null = osaamisalaKoodiState ?? null;

  try {
    const haettu: unknown = await EperusteetService.getTutkintoDetails(profiiliIdStr, kieliLang);
    const details = haettu as TutkintoDetailsSuunnitelmaan | null;
    tutkintoDetails = details;
    tutkinnonNimi = details?.nimi ?? "";
    // Perusteen yleiskuvaukset kuljetetaan tilassa eteenpäin, jotta
    // kysymyksenmuodostus saa työelämän sanaston käyttöönsä ilman uutta
    // lukukierrosta. Tyhjä arvo tarkoittaa, ettei peruste sisällä tekstiä.
    tutkinnonSuorittaneenOsaaminen = String(details?.suorittaneenOsaaminen ?? "");
    tutkinnonTyotehtavat = String(details?.tyotehtavatJoissaVoiToimia ?? "");

    // Jos opiskelija on valinnut osaamisalan, rajaa
    // rakennepuu vain yhteisiin pakollisiin + valitun osaamisalan
    // pakollisiin (valinnaiset säilyvät) sekä etsi osaamisalan nimi ja
    // tutkintonimike kontekstiksi LLM:lle. Jos osaamisalaa ei ole
    // valittu (opiskelija valitsi "Ei vielä valittu" tai tutkinnolla ei lainkaan
    // osaamisaloja), rakenne suodattuu vain yhteisiin pakollisiin.
    if (tutkintoDetails?.rakenne) {
      tutkintoDetails = {
        ...tutkintoDetails,
        rakenne: pruneRakenneByOsaamisala(tutkintoDetails.rakenne, osaamisalaKoodi),
      };
    }
    if (osaamisalaKoodi) {
      // Hae osaamisalan nimi LocalizedString-muotoisesta listasta.
      try {
        const detailsLoc = await EperusteetService.getTutkintoDetailsLocalized(profiiliIdStr);
        const oa = detailsLoc?.osaamisalat?.find?.((o) => String(o?.koodiarvo) === osaamisalaKoodi);
        if (oa) {
          osaamisalaNimi = resolveLocalizedString(oa.nimi, kieliLang, "fi") || "";
        }
        // Tutkintonimike-kytkös: löytyy `tutkintonimikkeet`-listalta
        // mikäli `osaamisalaKoodi`-kenttä on täytettynä.
        const tn = detailsLoc?.tutkintonimikkeet?.find?.(
          (t) => t?.osaamisalaKoodi === osaamisalaKoodi,
        );
        if (tn) {
          osaamisalaTutkintonimike = resolveLocalizedString(tn.nimi, kieliLang, "fi") || "";
        }
      } catch (e) {
        logger.info(
          "suunnitelma: osaamisala-nimen resolvointi epäonnistui:",
          (e as Error)?.message,
        );
      }
    } else {
      // Osaamisalan valinta on tekemättä. Haastattelun rajaus pysyy yhteisissä
      // pakollisissa osissa, mutta kerätään tarjolla olevien
      // osaamisalojen nimet kysymyksenmuodostuksen kontekstiksi.
      // Lista on tyhjä silloin kun tutkinnolla ei ole osaamisaloja.
      try {
        const detailsLoc = await EperusteetService.getTutkintoDetailsLocalized(profiiliIdStr);
        osaamisalaVaihtoehdot = (detailsLoc?.osaamisalat ?? [])
          .map((o) => resolveLocalizedString(o?.nimi, kieliLang, "fi") || "")
          .filter((n) => n.trim() !== "");
      } catch (e) {
        logger.info(
          "suunnitelma: osaamisalavaihtoehtojen resolvointi epäonnistui:",
          (e as Error)?.message,
        );
      }
    }
  } catch (e) {
    logger.info("suunnitelma: EperusteetService.getTutkintoDetails failed:", (e as Error)?.message);
  }

  if (state.aiheet.length > 0) {
    throw new Error("Aiheet on jo olemassa, ei voi luoda uusia");
  }

  const opiskelija = state.opiskelijaProfiili ?? {
    opinnot: { koulutukset: [] },
    luvatJaKortit: { items: [] },
    tyokokemus: [],
  };

  const aihePohja = aihePohjat[kieliLang] || aihePohjat.fi;

  // Kysymysaiheet ankkuroidaan tutkinnon nimeen, jotta opiskelija tietää mihin
  // "tutkinto" viittaa. ePerusteet-haku voi epäonnistua, jolloin nimi puuttuu ja
  // tutkintoon viitataan yleisesti kuten harrastusaiheessa.
  const ennenTutkintoa = (tutkinnonNimiLocal: string): string =>
    tutkinnonNimiLocal.trim()
      ? `ennen tutkintoa "${tutkinnonNimiLocal.trim()}"`
      : "ennen tutkintoa jonka osaamista tunnistetaan";

  const deriveTutkintoKysymysAiheita = (
    opp: OpiskelijaProfiili,
    tutkinnonNimiLocal: string,
  ): string[] => {
    const result: string[] = [];
    const koulutukset: OpiskelijaKoulutus[] = Array.isArray(opp?.opinnot?.koulutukset)
      ? opp.opinnot.koulutukset
      : [];

    let onTutkintoonLiittyviaOpintoja: boolean = false;

    const labels = koulutukset
      .filter((k) => {
        const v = String(k?.liittyyTutkintoon || "").trim();
        return v === "liittyy" || v === "saattaa_liittya";
      })
      .map((k) => {
        const tyyppi = String(k?.tyyppi || "");

        if (tyyppi === "lukio") {
          return "";
        }
        // Unionin kaikki kentät valinnaisina: muu-koulutuksella on vain kuvaus,
        // tutkintokentät ovat muilla tyypeillä.
        const kentat: Partial<
          Omit<AmmatillinenKoulutus, "tyyppi"> &
            Omit<AmmattikorkeakouluKoulutus, "tyyppi"> &
            Omit<MuuKoulutus, "tyyppi">
        > = k;
        const nimi = String(kentat.tutkintoTaiPaaine || "").trim();
        const aste = String(kentat.ammattiTutkinnonAste || "").trim();
        const valmistui =
          typeof kentat.valmistui === "boolean"
            ? kentat.valmistui
              ? "valmistui: kyllä"
              : "valmistui: ei"
            : "";
        const valmistumisvuosi =
          kentat.valmistumisvuosi != null ? `valmistumisvuosi: ${kentat.valmistumisvuosi}` : "";
        const aloittamisvuosi =
          kentat.aloittamisvuosi != null ? `aloittamisvuosi: ${kentat.aloittamisvuosi}` : "";
        const lopettamisvuosi =
          kentat.lopettamisvuosi != null ? `lopettamisvuosi: ${kentat.lopettamisvuosi}` : "";
        const suorituksenOsuus = kentat.suorituksenOsuus
          ? `suorituksen osuus: ${kentat.suorituksenOsuus}`
          : "";

        if (tyyppi === "muu") {
          const kuvaus = String(kentat.kuvaus || "").trim();
          const parts = [
            "muu",
            kuvaus,
            valmistui,
            valmistumisvuosi,
            aloittamisvuosi,
            lopettamisvuosi,
            suorituksenOsuus,
          ].filter(Boolean);

          onTutkintoonLiittyviaOpintoja = true;

          return `opintosuorituksia ${parts.join(", ")}`;
        }

        const parts: string[] = [];
        if (nimi) parts.push(nimi);
        if (tyyppi === "ammatillinenKoulutus" && aste) parts.push(`aste: ${aste}`);
        if (tyyppi === "ammattikorkeakoulu") parts.push("taso: AMK");
        if (tyyppi === "yliopisto") parts.push("taso: yliopisto");
        if (valmistui) parts.push(valmistui);
        if (valmistumisvuosi) parts.push(valmistumisvuosi);
        if (aloittamisvuosi) parts.push(aloittamisvuosi);
        if (lopettamisvuosi) parts.push(lopettamisvuosi);
        if (suorituksenOsuus) parts.push(suorituksenOsuus);

        onTutkintoonLiittyviaOpintoja = true;

        return `haastattelu opinnoista "${parts.join(", ")}" — mitä opiskeltiin, millaista osaamista koulutus kehitti ja miten opittu näkyi opintojen aikana käytännössä`;
      })
      .filter((s) => typeof s === "string" && s.trim().length > 0);

    result.push(...labels);

    if (!onTutkintoonLiittyviaOpintoja) {
      result.push(
        `mitä opintoja tai kursseja opiskelija on suorittanut ${ennenTutkintoa(tutkinnonNimiLocal)}`,
      );
    }
    return result;
  };

  const deriveTyokokemusKysymysAiheita = (
    opp: OpiskelijaProfiili,
    tutkinnonNimiLocal: string,
  ): string[] => {
    const tx: OpiskelijaTyokokemus[] = Array.isArray(opp?.tyokokemus) ? opp.tyokokemus : [];
    const list = tx
      .filter((w) => {
        const v = String(w?.liittyyTutkintoon || "").trim();
        return v === "liittyy" || v === "saattaa_liittya";
      })
      .map((w) => {
        const tehtava = String(w?.tehtava || "").trim();
        const tyonantaja = String(w?.tyonantaja || "").trim();
        const alkuK = w?.alkuKuukausi != null ? String(w.alkuKuukausi).padStart(2, "0") : "";
        const alkuV = w?.alkuVuosi != null ? String(w.alkuVuosi) : "";
        const loppuK = w?.loppuKuukausi != null ? String(w.loppuKuukausi).padStart(2, "0") : "";
        const loppuV = w?.loppuVuosi != null ? String(w.loppuVuosi) : "";
        const ajanjakso =
          alkuV || loppuV
            ? `ajanjakso: ${[alkuK && alkuV ? `${alkuK}/${alkuV}` : alkuV || "", loppuK && loppuV ? `${loppuK}/${loppuV}` : loppuV || ""].filter(Boolean).join("–")}`
            : "";
        const parts = [
          tehtava ? `tehtävä: ${tehtava}` : "",
          tyonantaja ? `työnantaja: ${tyonantaja}` : "",
          ajanjakso,
        ].filter(Boolean);
        const details = parts.join(", ");
        return `haastattelu miten työkokemus "${details}" liittyy tutkintoon jonka osaamista tunnistetaan, kysy ensimmäiseksi mitä teit tyypillisenä työpäivänä`;
      })
      .filter((s) => typeof s === "string" && s.trim().length > 0);

    if (list.length === 0) {
      list.push(
        `millaista työkokemusta opiskelijalla on ${ennenTutkintoa(tutkinnonNimiLocal)}, myös lyhytaikaiset työt kiinnostavat`,
      );
    }

    return list;
  };

  const deriveHarrastuksetKysymysAiheita = (
    _opp: OpiskelijaProfiili,
    _tutkinnonNimiLocal: string,
  ): string[] => {
    const base = `haastattelu tutkintoon jonka osaamista tunnistetaan liittyvistä merkittävistä tai pitkäaikaisista harrastuksista ja vapaaehtoistoiminnasta; huomioi vain harrastukset joilla on osaamisen tunnistamisen kannalta selkeä merkitys, älä kysy satunnaisista tai lyhytaikaisista harrastuksista`;
    return [base];
  };

  const opinnotTutkinnot = deriveTutkintoKysymysAiheita(opiskelija, tutkinnonNimi);
  const tyokokemusAiheet = deriveTyokokemusKysymysAiheita(opiskelija, tutkinnonNimi);
  const harrastusAiheet = deriveHarrastuksetKysymysAiheita(opiskelija, tutkinnonNimi);

  const enrichedAihePohjaInitial = (aihePohja || []).map((a) => {
    const key = String(a.key || "").trim();
    if (key === "opinnot") {
      return { ...a, kysymysAiheita: [...opinnotTutkinnot] } as Aihe;
    }
    if (key === "tyokokemus") {
      return { ...a, kysymysAiheita: [...tyokokemusAiheet] } as Aihe;
    }
    if (key === "harrastukset") {
      return { ...a, kysymysAiheita: [...harrastusAiheet] } as Aihe;
    }
    return a;
  });

  const enrichedAihePohja = enrichedAihePohjaInitial;

  let tutkinnonYhteenveto = "";
  try {
    // Jos opiskelija on valinnut osaamisalan, kerro siitä LLM:lle
    // jotta yhteenveto kohdentuu valittuun osaamisalaan (esim.
    // "Asiakaspalvelun osaamisala / Tarjoilija"). "Ei vielä valittu"
    // -tilanteessa osaamisalakontekstia ei lisätä.
    const osaamisalaKonteksti = osaamisalaNimi
      ? osaamisalaTutkintonimike
        ? `\n      - Opiskelijan valitsema osaamisala: "${osaamisalaNimi}" (${osaamisalaTutkintonimike}). Painota tätä osaamisalaa yhteenvedossa.`
        : `\n      - Opiskelijan valitsema osaamisala: "${osaamisalaNimi}". Painota tätä osaamisalaa yhteenvedossa.`
      : "";
    // Perusteen yleiskuvaukset tulevat mukana TUTKINNON TIEDOT
    // -JSONissa. Ohjataan LLM käyttämään niitä työelämän sanaston lähteenä ja
    // muistutetaan, että ne koskevat koko tutkintoa eivät yhtä osaamisalaa.
    const perusteKuvausOhje =
      tutkinnonSuorittaneenOsaaminen || tutkinnonTyotehtavat
        ? `\n      - Hyödynnä JSONin kenttiä "suorittaneenOsaaminen" ja "tyotehtavatJoissaVoiToimia": ne ovat ePerusteiden yleiskuvaukset siitä, mitä tutkinnon suorittanut osaa ja millaisissa työtehtävissä hän voi toimia. Poimi niistä työelämän sanastoa ja konkreettisia työtehtäviä yhteenvetoon.${
            osaamisalaNimi
              ? ` Valittu osaamisala on ensisijainen: kuvaukset koskevat koko tutkintoa ja voivat kertoa myös muiden osaamisalojen työtehtävistä, joten käytä niistä vain osaamisalaan "${osaamisalaNimi}" sopivat kohdat ja ohita muut.`
              : " Kuvaukset koskevat koko tutkintoa, joten älä painota niissä mainittua yksittäistä osaamisalaa."
          }`
        : "";
    const kehoteYhteenveto = outdent`
      TEHTÄVÄ:
      - Kirjoita VAIN kielellä "${kieliPrompt}" 4–6 virkkeen ytimekäs, sujuva yhteenveto tutkinnosta "${tutkinnonNimi}", sen ydinosa-alueista ja siitä, miten haastattelussa painotetaan ammatillisia tutkinnon osia, äläkä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty. Vältä listausta.${osaamisalaKonteksti}${perusteKuvausOhje}

      TUTKINNON TIEDOT (JSON):
        ${JSON.stringify(tutkintoDetails)}

      PALAUTA:
      - VAIN yhteenvetoteksti ilman otsikoita tai koodiaitoja.
    `;
    const resY = await runLLMWithRetry({
      prompt: kehoteYhteenveto,
      timeoutMs: 30_000,
      responseType: "text",
      model: "think",
      tag: "suunnitelma_yhteenveto",
    });
    tutkinnonYhteenveto = typeof resY === "string" ? resY : "";
    logger.debug("Tutkinnon yhteenveto:", tutkinnonYhteenveto);
  } catch (e) {
    logger.error(`VIRHE: Tutkinnon yhteenvedon luonti epäonnistui: ${(e as Error).message}`);
    tutkinnonYhteenveto = "";
  }

  for (const a of enrichedAihePohja) {
    const list = Array.isArray(a.kysymysAiheita) ? a.kysymysAiheita : [];
    const key = String(a.key || "");
    const header = key
      ? `kysymysAiheita aiheelle "${a.nimi}" (key: ${key}): ${list.length}`
      : `kysymysAiheita aiheelle "${a.nimi}": ${list.length}`;
    logger.debug(header);
    for (const s of list) {
      logger.debug(` * ${s}`);
    }
  }

  const roundOneDecimal = (n: number) => Math.round(n * 10) / 10;
  const clampPainotus = (n: number) => {
    if (!Number.isFinite(n)) return 0.1;
    const v = Math.max(0.1, Math.min(1.0, n));
    return roundOneDecimal(v);
  };

  let painotusByKey: Record<string, number> = {};
  let painotusListByIndex: number[] = [];
  try {
    const kehotePainotus = outdent`
      TEHTÄVÄ:
      - Aseta jokaiselle aiheelle "painotus" väliltä 0.1–1.0 (yhden desimaalin tarkkuus).
      - Painotus ohjaa kuinka paljon kysymyksiä kyseisestä aiheesta esitetään myöhemmin haastattelussa.

      KONTEKSTI:
      - Kieli: ${kieliPrompt}
      - Tutkinto: "${tutkinnonNimi}"
      - Tutkinnon yhteenveto (ohjaava teksti):
        ${tutkinnonYhteenveto}
      - Aihepohja (JSON):
        ${JSON.stringify(enrichedAihePohja)}

      SÄÄNNÖT:
      - Anna enempi painoarvoa useamman vuoden työkokemukselle kuin opintoihin.
      - Anna harrastuksille enemmän painoarvoa, jos muiden aiheiden painotus on matala.
      - Hyödynnä "liittyyTutkintoon"-tietoa: priorisoi kohdat, joissa arvo on "liittyy", toissijaisesti "saattaa_liittya".
      - Tavoittele järkevää kokonaismittaa: jos monessa aiheessa on paljon sisältöä, vältä antamasta kaikille arvoa 1.0.

      PALAUTA VAIN kelvollinen JSON-taulukko täsmälleen aiheiden järjestyksessä (ilman selityksiä, ilman markdownia):
      [
        { "key": string, "painotus": number }
      ]
    `;
    const parsedP = await runLLMWithRetry({
      prompt: kehotePainotus,
      timeoutMs: 30_000,
      responseType: "json",
      model: "think",
      tag: "suunnitelma_painotus",
    });

    const list = Array.isArray(parsedP)
      ? (parsedP as ({ key?: unknown; painotus?: unknown } | null)[])
      : [];

    if (list.length === enrichedAihePohja.length) {
      painotusListByIndex = list.map((it) => clampPainotus(Number(it?.painotus)));
    }

    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const k = String(item.key || "").trim();
      const p = Number(item.painotus);
      if (!k) continue;
      if (!Number.isFinite(p)) continue;
      painotusByKey[k] = clampPainotus(p);
    }
  } catch (e) {
    logger.error(`VIRHE: Painotusten luonti LLM:llä epäonnistui: ${(e as Error).message}`);
    painotusByKey = {};
    painotusListByIndex = [];
  }

  for (let i = 0; i < enrichedAihePohja.length; i++) {
    const a = enrichedAihePohja[i];
    const key = String(a?.key || "");
    let weight: number | undefined;
    if (Array.isArray(painotusListByIndex) && Number.isFinite(painotusListByIndex[i])) {
      weight = painotusListByIndex[i];
    } else if (key && Number.isFinite(painotusByKey[key])) {
      weight = painotusByKey[key];
    }
    if (Number.isFinite(weight)) {
      const w = Number(weight);
      if (w >= 0.1 && w <= 1.0) {
        a.painotus = roundOneDecimal(w);
      } else {
        a.painotus = clampPainotus(w);
      }
    }
  }

  for (const key in painotusByKey) {
    const w = painotusByKey[key];
    logger.debug(`painotus: ${key} = ${w}`);
  }

  try {
    const threadId = String(state.threadId || "").trim();
    if (threadId) {
      await kirjaaHaastatteluAloitettu({
        threadId,
        tutkintoId: Number(state.tutkintoId || 0),
        profiiliId: state.profiiliId ?? null,
        osaamisalaKoodi,
        kieli: rawLang,
      });
      await tallennaSuunnitelma(threadId, enrichedAihePohja);
    }
  } catch (e) {
    logger.warn("suunnitelma: analytics/persist failed", e);
  }

  return {
    aiheet: enrichedAihePohja,
    nykyinenAiheIndeksi: 0,
    keskustelunTila: "uusi_aihe",
    tutkinnonNimi: tutkinnonNimi,
    tutkinnonYhteenveto,
    // Kuljeta osaamisalakonteksti eteenpäin kysymyksenmuodostus-
    // ja raportti-noodeille. Kun osaamisalaa ei ole valittu, nimikentät jäävät
    // tyhjiksi ja `osaamisalaVaihtoehdot` kertoo tarjolla olevat alat.
    osaamisalaKoodi,
    osaamisalaNimi,
    osaamisalaTutkintonimike,
    osaamisalaVaihtoehdot,
    // Perusteen yleiskuvaukset kysymyksenmuodostuksen kontekstiksi.
    tutkinnonSuorittaneenOsaaminen,
    tutkinnonTyotehtavat,
  } satisfies Partial<typeof AgentinTila.Update>;
}
