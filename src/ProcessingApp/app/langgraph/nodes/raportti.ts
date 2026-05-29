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
  OpiskelijaTyokokemus,
  RaporttiData,
  RaporttiOsaaminenKohta,
  VapaaAjanOsaaminen,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import outdent from "outdent";
import { kirjaaTilasto, type TutkintoTiedot } from "../../services/analyticsService";
import type { Lang } from "../../services/eperusteetService";
import { EperusteetService } from "../../services/eperusteetService";
import { tallennaRaportti } from "../../services/interviewsService";
import { runLLMWithRetry } from "../llm";
import type { AgentinTila, AgentinTilaState } from "../schemas/agentinTila";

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
  const threadId = String((state as any)?.threadId || "").trim();
  logger.info(`[${threadId}] Aloitetaan raportin luonti`);

  const rawLang = state.kieli;
  const kieliPrompt = state.kieliPrompt;
  if (!rawLang || !kieliPrompt) {
    throw new Error(
      "AgentinTila.kieli/kieliPrompt puuttuu; aloitaHaastattelu ei ole asettanut kieltä.",
    );
  }
  const kieliLang = rawLang as Lang;
  const tutkintoIdStr = String(state.tutkintoId);
  const tutkinnonNimi = state.tutkinnonNimi;

  const historyArr = Array.isArray((state as any)?.keskusteluHistoria)
    ? (state as any).keskusteluHistoria
    : [];
  if (historyArr.length === 0) {
    throw new Error("keskusteluhistoria on tyhjä. Suorita haastattelu loppuun ennen raportin pyytämistä.");
  }

  const hiddenIdsArr: string[] = Array.isArray((state as any)?.hiddenMessageIds)
    ? ((state as any).hiddenMessageIds as string[])
    : [];
  const hiddenIds = new Set<string>(hiddenIdsArr);
  const siivottuHistoria = historyArr.filter((m: any) => !hiddenIds.has(String(m?.id ?? "")));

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

  const OpiskelijaIlmanLupiaJaKortteja = (() => {
    try {
      const clone = JSON.parse(JSON.stringify(opiskelija));
      if (clone && typeof clone === "object") {
        delete (clone as any).luvatJaKortit;
      }
      return clone;
    } catch {
      return opiskelija;
    }
  })();

  const kieliLisaohje =
    kieliPrompt === "svenska"
      ? `- Använd alltid ordet "studerande" (inte "student" eller "elev") på svenska.\n      `
      : "";

  let yhteenvetoTeksti = "";
  {
    const kehote = outdent`
      Kirjoita VAIN kielellä "${kieliPrompt}" tiivis yhteenveto opiskelijasta opiskelijaprofiilin ja haastattelun perusteella (noin 4-8 virkettä tietojen laajuuden mukaan), äläkä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty:

      Tutkinnon nimi: ${tutkinnonNimi}

      Opiskelijan profiili (JSON):
      ${JSON.stringify(opiskelija)}

      Keskusteluhistoria (JSON, siivottu, ilman hylättyjä viestejä):
      ${JSON.stringify(siivottuHistoria)}

      Ohjeistus:
      ${kieliLisaohje}- Painota ammatillisia tutkinnon osia ja niihin liittyvää tekemistä.
      - Hyödynnä opiskelijaprofiilin "liittyyTutkintoon" -merkintää: priorisoi tiedot, joissa arvo on "liittyy", ja toissijaisesti "saattaa_liittya"; älä huomioi tietoja, joissa arvo on "ei_liity".
      - Käytä AINA selkeää kappalejakoa, jotta teksti on helppolukuista.
      - Palauta VAIN yhteenveto ilman esipuhetta tai jälkikommentteja.
    `;
    const res = await runLLMWithRetry({
      prompt: kehote,
      timeoutMs: 20_000,
      responseType: "text",
      model: "think",
      tag: "raportti_yhteenveto",
    });
    if (!res || typeof res !== "string" || !res.trim()) {
      logger.error("raportti: LLM-yhteenveto epäonnistui: tyhjä tai virheellinen vastaus");
      throw new Error("LLM step failed: raportti_yhteenveto");
    }
    yhteenvetoTeksti = res.trim();
  }

  const opinnot = (opiskelija as any)?.opinnot ?? {
    perusKoulu: { status: "osittain_tai_epavarma", valmistumisvuosi: null },
    koulutukset: [],
  };
  const luvatJaKortit = (opiskelija as any)?.luvatJaKortit ?? { items: [] };
  const opinnotUlkomailla = (opiskelija as any)?.opinnotUlkomailla ?? {
    suorittanut: false,
    opinnot: [],
  };
  const tyokokemus = Array.isArray(opiskelija?.tyokokemus) ? opiskelija.tyokokemus : [];
  let vapaaAikaJaHarrastukset: VapaaAjanOsaaminen[] = [];
  {
    const kokoHistoria = siivottuHistoria;
    if (kokoHistoria.length > 0) {
      const yksinkertaistettuHistoria = kokoHistoria.map((e: any) => ({
        role: e?.role,
        aihe: e?.aihe,
        viesti: e?.viesti,
      }));
      const historiastaPoimintaPrompt = outdent`
        Saat opiskelijan haastattelun keskusteluhistorian (JSON). Poimi sieltä opiskelijan vapaa-ajan harrastukset ja kiinnostuksen kohteet.
        Käytä ENSISIJAISESTI käyttäjän ("user") vastauksia; assistentin ("assistant") viestit antavat vain kontekstia.
        Kirjoita KAIKKI seuraavat tekstikentät VAIN kielellä "${kieliPrompt}", äläkä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty.
        Muodosta 3–8 riviä, jos tietoa on. Jokaisessa:
        - Nimi: Kielellä "${kieliPrompt}" harrastuksen nimi (yksi sana tai lyhyt fraasi).
        - Vuodet: Kielellä "${kieliPrompt}" kokemus vuosina kokonaislukuna, jos ilmenee; muuten tyhjä
        - Lisätiedot: ["lyhyt lisätieto", ...] enintään 3 kpl, jokainen kielellä "${kieliPrompt}". Kirjoita lyhyitä, pilkulla erotettavia lauseenosia (vain ensimmäinen voi alkaa isolla alkukirjaimella).

        HUOMIOITAVAA:
        - ÄLÄ poimi asioita, jotka käyttäjä on maininnut vain selityksenä sille, miksi hänellä EI ole harrastuksia (esim. lasten kuskaaminen, peruskunnon ylläpito, arkiset kotityöt, satunnainen lenkkeily, satunnainen neulominen).
        - Huomioi vain harrastukset, joilla on osaamisen tunnistamisen kannalta merkitystä (esim. vapaaehtoistyö, järjestötoiminta, tavoitteellinen urheilu, kädentaidot).
        - Jos harrastus on mainittu "satunnaisena" tai "ei merkittävänä" tai vain ajankuluna ilman tavoitteellisuutta, ÄLÄ lisää sitä listalle.
        - Jos harrastuksen yhteys tutkintoon on epäselvä eikä käyttäjä ole pystynyt perustelemaan yhteyttä kysyttäessä, ÄLÄ lisää sitä listalle.
        - Jos käyttäjä sanoo "ei ole harrastuksia" tai "ei merkittäviä harrastuksia", älä keksi niitä väkisin arkisista asioista tai pienistä maininnoista.

        Keskusteluhistoria (JSON):
        ${JSON.stringify(yksinkertaistettuHistoria)}

        Palauta VAIN JSON-taulukko täsmälleen tällä avainkirjoituksella (Nimi, Vuodet, Lisätiedot). Älä lisää selityksiä tai koodiaitoja.
      `;
      const parsed1 = await runLLMWithRetry({
        prompt: historiastaPoimintaPrompt,
        timeoutMs: 30_000,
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

      const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

      const mapped = (parsed1 as any[])
        .map((x: any) => {
          const nimiRaw = String(x?.Nimi ?? x?.nimi ?? "").trim();
          const nimi = capFirst(nimiRaw);
          const vuodetRaw = x?.Vuodet ?? x?.vuodet;
          const vuodet = vuodetRaw == null || vuodetRaw === "" ? null : Number(vuodetRaw);
          const lisatiedotArrRaw = Array.isArray(x?.Lisätiedot ?? x?.lisatiedot)
            ? (x?.Lisätiedot ?? x?.lisatiedot)
            : [];
          const lisatiedotTrimmed = lisatiedotArrRaw
            .map((s: any) => String(s || "").trim())
            .filter(Boolean);
          let lisatiedot: string[] = [];
          if (lisatiedotTrimmed.length > 0) {
            const firstDetail = capFirst(lisatiedotTrimmed[0]);
            const restDetails = lisatiedotTrimmed.slice(1).map((s: string) => {
              const str = String(s || "");
              if (!str) return "";
              return str.charAt(0).toLowerCase() + str.slice(1);
            });
            lisatiedot = [firstDetail, ...restDetails].filter(Boolean);
          }
          if (!nimi) return null;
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
  try {
    const details = await EperusteetService.getTutkintoDetails(tutkintoIdStr, kieliLang);

    const isCommonUnitsName = (name: string): boolean => {
      const n = String(name || "").toLowerCase();
      return (
        n.includes("yhteiset tutkinnon osat") ||
        n.includes("gemensamma examensdelar") ||
        n.includes("common units")
      );
    };

    const compareToThreshold = (
      y: number | null | undefined,
      m: number | null | undefined,
      ty: number,
      tm: number,
    ): 1 | 0 | -1 => {
      const year = typeof y === "number" ? y : null;
      const month = typeof m === "number" ? m : null;
      if (!year) return 0;
      if (year > ty) return 1;
      if (year < ty) return -1;

      if (month == null) return 0;
      return month >= tm ? 1 : -1;
    };

    const getNum = (v: any): number | null => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : null;
    };

    const evaluateCommonUnitsBaseline = (): {
      taso: "osaamista" | "jonkin_verran_osaamista" | "ei_tunnistettu";
      reason: string;
    } => {
      try {
        const koulutukset: any[] = Array.isArray((opiskelija as any)?.opinnot?.koulutukset)
          ? (opiskelija as any).opinnot.koulutukset
          : [];

        let hasOsaamista = false;
        let hasJvo = false;

        for (const k of koulutukset) {
          const tyyppi = k?.tyyppi;
          const valmistui = k?.valmistui === true;

          if (tyyppi === "lukio") {
            if (valmistui) {
              const vy = getNum(k?.valmistumisvuosi);
              if (vy != null && vy >= 2005) {
                logger.debug(`YTO: completed modern lukio detected (year ${vy})`);
                hasOsaamista = true;
              }
            } else {
              const ay = getNum(k?.aloittamisvuosi);
              if (ay != null && ay >= 2005) {
                logger.debug(`YTO: ongoing lukio detected (start year ${ay})`);
                hasJvo = true;
              }
            }
            continue;
          }

          if (tyyppi === "ammatillinenKoulutus") {
            const aste = String(k?.ammattiTutkinnonAste || "").toLowerCase();
            if (aste !== "perustutkinto") continue;
            if (valmistui) {
              const vy = getNum(k?.valmistumisvuosi);
              if (vy != null && vy >= 2015) {
                logger.debug(`YTO: completed modern PT detected (year ${vy})`);
                hasOsaamista = true;
              }
            } else {
              const ay = getNum(k?.aloittamisvuosi);
              if (ay != null && ay >= 2015) {
                logger.debug(`YTO: ongoing PT detected (start year ${ay})`);
                hasJvo = true;
              }
            }
          }
        }

        if (hasOsaamista) {
          return {
            taso: "osaamista",
            reason: "Baseline from studies (completed lukio >= 2005 or PT >= 2015)",
          };
        }
        if (hasJvo) {
          return {
            taso: "jonkin_verran_osaamista",
            reason: "Baseline from studies (ongoing lukio >= 2005 or PT >= 2015)",
          };
        }
      } catch (err) {
        logger.warn("YTO: baseline evaluation failed:", err);
      }
      return { taso: "ei_tunnistettu", reason: "" };
    };

    async function arvioiTasoJaAnalyysi(
      nimi: string,
      context: any,
      underCommonUnits: boolean,
    ): Promise<{
      taso: "osaamista" | "jonkin_verran_osaamista" | "ei_tunnistettu";
      analyysi: string;
    }> {
      const stripHtml = (html: string) =>
        String(html || "")
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const limit = (s: string | null, max: number) => (s && s.length > max ? s.slice(0, max) : s);
      const oso =
        typeof context?.ammattitaidonOsoittamistavat === "string"
          ? stripHtml(context.ammattitaidonOsoittamistavat)
          : null;
      const kohdealueetArr = Array.isArray(context?.ammattitaitovaatimustenKohdealueet)
        ? (context.ammattitaitovaatimustenKohdealueet as string[])
        : [];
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
      const jarjestysOhjeKielittain: Record<Lang, string> = {
        fi: "- Erottele kategoriat erillisiksi riveiksi tässä järjestyksessä: Työkokemus, Opinnot, Harrastukset.",
        sv: "- Dela upp kategorierna på separata rader i denna ordning: Arbetserfarenhet, Studier, Hobbyer.",
        en: "- Separate the categories into distinct lines in this order: Work experience, Studies, Hobbies.",
      };
      const riviFormaattiKielittain: Record<Lang, string> = {
        fi: '- Rivin muoto: "Työkokemus: <lyhyt perustelu>" (tai "Opinnot: ...", "Harrastukset: ...").',
        sv: '- Radformat: "Arbetserfarenhet: <kort motivering>" (eller "Studier: ...", "Hobbyer: ...").',
        en: '- Line format: "Work experience: <short justification>" (or "Studies: ...", "Hobbies: ...").',
      };
      const jarjestysOhje = jarjestysOhjeKielittain[kieliLang] || jarjestysOhjeKielittain.fi;
      const riviFormaatti = riviFormaattiKielittain[kieliLang] || riviFormaattiKielittain.fi;

      if (underCommonUnits) {
        const baseline = evaluateCommonUnitsBaseline();
        if (baseline.taso !== "ei_tunnistettu") {
          logger.debug(`YTO: baseline result for "${nimi}": ${baseline.taso} (${baseline.reason})`);
          const reasonByLang: Record<Lang, string> = {
            fi:
              baseline.taso === "osaamista"
                ? "Peruste: valmistunut lukiosta 8/2005 jälkeen tai ammatillinen perustutkinto suoritettu 8/2015 jälkeen."
                : "Peruste: keskeneräiset lukio-opinnot 8/2005 jälkeen tai keskeneräinen ammatillinen perustutkinto 8/2015 jälkeen.",
            sv:
              baseline.taso === "osaamista"
                ? "Grund: avlagd gymnasieexamen efter 8/2005 eller yrkesinriktad grundexamen efter 8/2015."
                : "Grund: pågående gymnasiestudier efter 8/2005 eller pågående yrkesinriktad grundexamen efter 8/2015.",
            en:
              baseline.taso === "osaamista"
                ? "Basis: completed upper secondary after 8/2005 or VET basic qualification after 8/2015."
                : "Basis: ongoing upper secondary studies after 8/2005 or ongoing VET basic qualification after 8/2015.",
          };
          return { taso: baseline.taso, analyysi: reasonByLang[kieliLang] || reasonByLang.fi };
        }

        logger.debug(`YTO: no baseline found for "${nimi}", defaulting to ei_tunnistettu`);
        return {
          taso: "ei_tunnistettu",
          analyysi: "",
        };
      }

      const prompt = outdent`
          Arvioi opiskelijan osaaminen tutkinnon osaan "${nimi}" ja kirjoita lyhyt perustelu. Käytä kirjoitusmuotona kolmatta persoonaa.
          Opiskelijan profiili (JSON): ${JSON.stringify(OpiskelijaIlmanLupiaJaKortteja)}
          Vapaa-ajan osaaminen ja harrastukset (JSON): ${JSON.stringify(vapaaAikaJaHarrastukset)}
          Haastattelun keskusteluhistoria (JSON, siivottu, ilman hylättyjä viestejä): ${JSON.stringify(siivottuHistoria)}
          Tutkinnon osan tiedot (JSON): ${JSON.stringify(tutkinnonOsanTiedot)}

          Muodosta "analyysi" seuraavasti (pidä se yhtenä merkkijonona):
          ${jarjestysOhje}
          - Lisää rivi VAIN, jos kyseiselle kategorialle löytyy perusteltu yhteys tämän nimenomaisen tutkinnon osan tietoihin.
          - TYÖKOKEMUS: arvioi jokaisen työkokemuskohdan todellinen merkitys tähän tutkinnon osaan huomioimalla sekä kesto että tuoreus. Pitkäkestoinen (vähintään ~1 vuosi) ja tuore kokemus on huomattavasti merkittävämpää kuin lyhyt tai vanha. Jos kokemus on sekä lyhytkestoinen (alle ~6 kk) että vanha (päättynyt yli ~10 vuotta sitten), älä huomioi sitä tämän tutkinnon osan analyysissä lainkaan, ellei yhteys ole poikkeuksellisen vahva ja konkreettinen. Lyhyt mutta tuore kokemus tai pitkä mutta vanha kokemus voidaan mainita tapauskohtaisesti, mutta selvästi pienemmällä painoarvolla kuin pitkä ja tuore kokemus.
          - OPINNOT: arvioi jokaisen opintokohdan todellinen merkitys tähän tutkinnon osaan huomioimalla sekä laajuus että tuoreus. Laaja (tutkinto tai merkittävä opintokokonaisuus) ja tuore koulutus on huomattavasti merkittävämpää kuin lyhyt kurssi tai vanha opinto. Jos opinto on sekä suppea (yksittäinen lyhytkurssi) että vanha (suoritettu yli ~10 vuotta sitten), älä huomioi sitä tämän tutkinnon osan analyysissä lainkaan, ellei yhteys ole poikkeuksellisen vahva ja konkreettinen. Suppea mutta tuore opinto tai laaja mutta vanha opinto voidaan mainita tapauskohtaisesti, mutta selvästi pienemmällä painoarvolla kuin laaja ja tuore opinto.
          - Hyödynnä "liittyyTutkintoon"-merkintää sekä opinnoissa että työkokemuksessa: priorisoi kohdat, joissa arvo on "liittyy", toissijaisesti "saattaa_liittya"; älä huomioi "ei_liity".
          - Perustele lyhyesti viittaamalla juuri tähän tutkinnon osaan liittyvään tekemiseen/osaamiseen.
          - Pyri vertaamaan havaittua osaamista tutkinnon osan ammattitaitovaatimuksiin ja ammattitaidon osoittamistapoihin; älä tee yli-tulkintoja tai päättele puuttuvaa tietoa.
          - Älä johda erityisosaamista pelkkien siirrettävien yleisten taitojen perusteella; vaadi suora kytkentä tämän tutkinnon osan ammattitaitovaatimuksiin tai ammattitaidon osoittamistapoihin.
          - Jos käyttäjä on eksplisiittisesti kertonut, ettei kokemusta ole tietyltä osa-alueelta, älä lisää siitä riviä.
          - Nimeä lyhyesti vähintään yksi tähän tutkinnon osaan kuuluva ammattitaitovaatimus tai ammattitaidon osoittamistapa, johon havainto kiinnittyy; muussa tapauksessa jätä rivi pois.
          - Harrastuksista huomioi VAIN harrastukset, joissa on pitkäaikaista ja vakavaa/merkittävää panostusta; ohita lyhytaikaiset tai satunnaiset.
          - Älä pidä kortteja tai passeja (esimerkiksi hygieniapassi, anniskelupassi, työturvallisuuskortti, ajokortti) näyttönä siitä, että tämän tutkinnon osan ammattitaitovaatimukset täyttyvät; voit mainita ne analyysissä vain taustatietona, mutta ne eivät saa vaikuttaa tason valintaan.
          ${riviFormaatti}
          - Älä käytä luettelomerkkejä tai lisätekstiä. Erota rivit rivinvaihdolla (\n).
          - Jos mikään kategoria ei täyty, käytä tyhjää merkkijonoa.
          - Kirjoita analyysi VAIN kielellä "${kieliPrompt}", äläkä käytä mitään muuta kieltä riippumatta siitä, mitä muita kieliä on aiemmin käytetty.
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
          {"taso":"<osaamista|jonkin_verran_osaamista|ei_tunnistettu>","analyysi":"<0-3 riviä kategoriakohtaista analyysiä>"}
        `;
      await throttleLLMStart();
      logger.debug(
        `[raportti][LLM][unit_arvio] calling LLM for "${nimi}" (underCommonUnits=${underCommonUnits}) at ${new Date().toISOString()}`,
      );
      const parsed: any = await runLLMWithRetry({
        prompt,
        timeoutMs: 30_000,
        responseType: "json",
        model: "think",
        tag: "raportti_unit_arvio",
      });
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        logger.error(
          "raportti: yksikköarvion LLM-vaihe epäonnistui: tyhjä tai virheellinen JSON-vastaus",
        );
        throw new Error("LLM step failed: raportti_unit_arvio");
      }

      const rawTaso = String(parsed?.taso || "").toLowerCase();
      const taso: "osaamista" | "jonkin_verran_osaamista" | "ei_tunnistettu" =
        rawTaso.includes("osaamista") && !rawTaso.includes("jonkin")
          ? "osaamista"
          : rawTaso.includes("jonkin")
            ? "jonkin_verran_osaamista"
            : "ei_tunnistettu";
      let analyysi = String(parsed?.analyysi ?? "")
        .replace(/\r\n/g, "\n")
        .trim();
      if (analyysi) {
        const normalized = analyysi
          .split("\n")
          .map((line: string) => line.trim())
          .filter(Boolean);
        const pickFirstFor = (category: string) =>
          normalized.find((l: string) =>
            l.toLowerCase().startsWith(`${category.toLowerCase()}:`),
          ) || null;
        const categoriesByLang: Record<Lang, string[]> = {
          fi: ["Työkokemus", "Opinnot", "Harrastukset"],
          sv: ["Arbetserfarenhet", "Studier", "Hobbyer"],
          en: ["Work experience", "Studies", "Hobbies"],
        };
        const categories = categoriesByLang[kieliLang] || categoriesByLang.fi;
        const ordered = categories.map((c) => pickFirstFor(c)).filter(Boolean) as string[];
        analyysi = ordered.join("\n");
      } else {
        analyysi = "";
      }

      return { taso, analyysi };
    }

    async function mapNode(
      node: any,
      underCommonUnits: boolean,
    ): Promise<RaporttiOsaaminenKohta | null> {
      if (!node) return null;
      if (node.type === "unit") {
        const nimi = node.nimi ?? "";
        const { taso, analyysi } = await arvioiTasoJaAnalyysi(nimi, node, underCommonUnits);
        return {
          type: "unit",
          nimi,
          tutkinnonOsaId: node.tutkinnonOsaId ?? null,
          laajuus: node.laajuus ?? null,
          taso,
          analyysi,
        };
      }
      if (node.type === "group") {
        const nimi = node.nimi ?? null;
        const children = Array.isArray(node.osat) ? node.osat : [];
        const nextUnderCommon = underCommonUnits || isCommonUnitsName(String(nimi || ""));
        const mappedChildren = (
          await Promise.all(children.map((child: any) => mapNode(child, nextUnderCommon)))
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

    const mapped = await mapNode(details?.rakenne, false);
    if (mapped) rakenne = mapped;
  } catch (e) {
    const msg = String((e as Error)?.message || "");

    if (msg.startsWith("LLM step failed:")) {
      throw e;
    }
    logger.error(`VIRHE: Tutkinnon rakenteen käsittely epäonnistui: ${msg}`);
  }

  const raporttiData: RaporttiData = {
    yhteenveto: yhteenvetoTeksti,
    aiempiOsaaminen: {
      opinnot,
      opinnotUlkomailla,
      luvatJaKortit,
      tyokokemus,
      vapaaAikaJaHarrastukset,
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
              node.osat.forEach((child) => walk(child));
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
    },
  };

  try {
    const threadId = String((state as any)?.threadId || "").trim();
    if (threadId) {
      const workYears = computeWorkExperienceYears(
        Array.isArray(opiskelija?.tyokokemus) ? opiskelija.tyokokemus : [],
      );

      const osaTulokset: Array<{ tutkinnonOsaId: number | null; tunnistusTaso: string }> = [];
      const keraaOsat = (node: RaporttiOsaaminenKohta | undefined) => {
        if (!node) return;
        if (node.type === "unit") {
          osaTulokset.push({
            tutkinnonOsaId: node.tutkinnonOsaId ?? null,
            tunnistusTaso: node.taso,
          });
          return;
        }
        if (node.type === "group" && Array.isArray(node.osat)) {
          node.osat.forEach((child) => keraaOsat(child));
        }
      };
      keraaOsat(rakenne);

      const koulutuksetArr: any[] = Array.isArray(opinnot?.koulutukset) ? opinnot.koulutukset : [];
      const liittyyFn = (e: any) =>
        e?.liittyyTutkintoon === "liittyy" || e?.liittyyTutkintoon === "saattaa_liittya";
      const ammatilliset = koulutuksetArr.filter((k) => k.tyyppi === "ammatillinenKoulutus");
      const lukiot = koulutuksetArr.filter((k) => k.tyyppi === "lukio");
      const korkeakoulut = koulutuksetArr.filter(
        (k) => k.tyyppi === "ammattikorkeakoulu" || k.tyyppi === "yliopisto",
      );
      const hasRecognized = osaTulokset.some(
        (u) => u.tunnistusTaso === "osaamista" || u.tunnistusTaso === "jonkin_verran_osaamista",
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
        tunnistettuTyokokemuksella: tyokokemus.some(liittyyFn),
        tunnistettuKoulutuksella: koulutuksetArr.some(liittyyFn) || liittyyFn(opinnot?.perusKoulu),
        tunnistettuMuulla: vapaaAikaJaHarrastukset.length > 0 && hasRecognized,
        muuOsaaminen: vapaaAikaJaHarrastukset.length > 0,
      };

      await kirjaaTilasto({
        threadId,
        tutkintoId: Number(state.tutkintoId || 0),
        tyokokemusVuodet: workYears,
        tulokset: osaTulokset,
        tutkintoTiedot,
      });

      await tallennaRaportti(threadId, {
        tutkinto: {
          id: String(state.tutkintoId ?? ""),
          nimi: String(state.tutkinnonNimi ?? ""),
        },
        raportti: raporttiData,
      });
    }
  } catch (e) {
    logger.warn("raportti: analytics/persist failed", e);
  }

  return {
    raportti: raporttiData,
  } satisfies Partial<typeof AgentinTila.Update>;
}
