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

/**
 * YTO-sääntömoottorin lähdedatan poiminta Koski-vastauksesta.
 *
 * Poimitaan vain ne opiskeluoikeudet, joita OPH-3887-2026:n liitteet 1–4
 * koskevat: lukiokoulutus (liitteet 1–2) ja ammatillinen **perustutkinto**
 * (liitteet 3–4). Ylioppilastutkinto, korkeakouluopinnot ja valmentava koulutus
 * jätetään pois (11.8.2026 linjaus, OPH §2.2–2.3).
 *
 * Poiminta säilyttää kaksitasoisen rakenteen, koska säännöt tarvitsevat
 * molemmat tasot:
 *   - lukio:        oppiaine (AI, MA, A + kieli EN) → moduulit/kurssit (ÄI1, MAY1)
 *   - ammatillinen: tutkinnon osa (106727)          → YTO:n osa-alueet (VVAI22, MLFK)
 */

import type { YtoLaajuusYksikko, YtoLahde, YtoSuoritusRivi, YtoSuoritusRyhma } from "@ostu/models";
import type { KoskiOppija, KoskiOsasuoritus, KoskiSuoritus } from "./koskiSchema";

/** Koodiston `opintojenlaajuusyksikko` koodiarvo → Aimon yksikkö. */
const LAAJUUSYKSIKKO: Record<string, YtoLaajuusYksikko> = {
  "2": "op",
  "4": "kurssi",
  "6": "osp",
};

/**
 * Koodisto, jolla ammatillisen perustutkinnon YTO-osa-alueet tunnistetaan.
 * Käytetään sekä 2015–2018 (AI, TK1, VK, MA, FK, TVT, ...) että 2018–2026
 * (VVAI22, VVTK, MLMA, YTTH, ...) rakenteissa.
 */
const AMMATILLISEN_OPPIAINEET = "ammatillisenoppiaineet";

function yksikko(osa: KoskiOsasuoritus): YtoLaajuusYksikko | undefined {
  const yks = osa.koulutusmoduuli?.laajuus?.yksikkö;
  if (!yks) return undefined;
  const koodilla = yks.koodiarvo ? LAAJUUSYKSIKKO[yks.koodiarvo] : undefined;
  if (koodilla) return koodilla;
  const lyhyt = (yks.lyhytNimi?.fi ?? "").toLowerCase();
  if (lyhyt === "op") return "op";
  if (lyhyt === "osp") return "osp";
  if (lyhyt.startsWith("kurssi")) return "kurssi";
  return "muu";
}

/**
 * Hyväksytysti suoritettu = vähintään yksi arviointi tai hyväksiluku. Sama
 * tulkinta kuin `suorituksenOsuus`-heuristiikassa. Hylätty arviointi
 * (`hyväksytty: false`) ei kelpaa.
 */
function onHyvaksytty(osa: KoskiOsasuoritus): boolean | undefined {
  const arviot = osa.arviointi ?? [];
  if (arviot.length > 0) {
    return arviot.some((a) => a.hyväksytty !== false);
  }
  return osa.tunnustettu != null ? true : undefined;
}

/** Viimeisin arvosana; lukiossa numeerinen 4–10 tai `S` (suoritettu). */
function arvosana(osa: KoskiOsasuoritus): string | undefined {
  const arviot = osa.arviointi ?? [];
  return arviot.at(-1)?.arvosana?.koodiarvo ?? undefined;
}

function rivi(osa: KoskiOsasuoritus): YtoSuoritusRivi {
  const km = osa.koulutusmoduuli;
  const out: YtoSuoritusRivi = {};
  const koodi = km?.tunniste?.koodiarvo;
  if (koodi) out.koodi = koodi;
  const koodisto = km?.tunniste?.koodistoUri;
  if (koodisto) out.koodisto = koodisto;
  const nimi = km?.tunniste?.nimi?.fi;
  if (nimi) out.nimi = nimi;
  const laajuus = km?.laajuus?.arvo;
  if (typeof laajuus === "number") out.laajuus = laajuus;
  const yks = yksikko(osa);
  if (yks) out.laajuusYksikko = yks;
  if (typeof km?.pakollinen === "boolean") out.pakollinen = km.pakollinen;
  const arvo = arvosana(osa);
  if (arvo) out.arvosana = arvo;
  const hyv = onHyvaksytty(osa);
  if (hyv !== undefined) out.hyvaksytty = hyv;
  const kieli = km?.kieli?.koodiarvo;
  if (kieli) out.kieli = kieli;
  const oppimaara = km?.oppimäärä?.koodiarvo;
  if (oppimaara) out.oppimaara = oppimaara;
  return out;
}

function ryhma(osa: KoskiOsasuoritus): YtoSuoritusRyhma {
  const lapset = osa.osasuoritukset ?? [];
  const out: YtoSuoritusRyhma = rivi(osa);
  if (lapset.length > 0) out.osat = lapset.map(rivi);
  return out;
}

/** Onko rivi ammatillisen perustutkinnon YTO-tutkinnon osa (sisältää osa-alueita)? */
function onYtoTutkinnonOsa(osa: KoskiOsasuoritus): boolean {
  return (osa.osasuoritukset ?? []).some(
    (lapsi) =>
      lapsi.koulutusmoduuli?.tunniste?.koodistoUri === AMMATILLISEN_OPPIAINEET ||
      lapsi.tyyppi?.koodiarvo === "ammatillisentutkinnonosanosaalue",
  );
}

function vuosiOf(date?: string | null): number | null {
  if (!date || typeof date !== "string") return null;
  const m = date.match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

export interface YtoPoimintaEhdot {
  /**
   * Kutsujan (`koskiParser`) päättelemä `ammattiTutkinnonAste ===
   * "perustutkinto"` -tarkistus koulutustyyppikoodista. Annetaan funktiona,
   * jotta astekoodiston mappaus pysyy yhdessä paikassa.
   */
  onPerustutkinto: (astekoodi: string) => boolean;
  /**
   * Onko suoritus AHOT-kohdetutkinto eli se tutkinto, jota opiskelija on
   * hakemassa? Kohdetutkinnon omia YTO-suorituksia ei saa käyttää lähteenä:
   * muuten tutkinto tunnistaisi osaamisen itsestään.
   */
  onKohdetutkinto: (diaarinumero: string | null, koulutuskoodi: string | null) => boolean;
}

/** Poimii YTO-sääntömoottorin lähteet Koski-vastauksesta. */
export function keraaYtoLahteet(oppija: KoskiOppija, ehdot: YtoPoimintaEhdot): YtoLahde[] {
  const lahteet: YtoLahde[] = [];

  for (const oo of oppija.opiskeluoikeudet ?? []) {
    const tyyppi = oo.tyyppi?.koodiarvo;
    if (tyyppi !== "lukiokoulutus" && tyyppi !== "ammatillinenkoulutus") continue;

    // Mitätöidyt opiskeluoikeudet ohitetaan samoin kuin muussakin tuonnissa.
    const jaksot = oo.tila?.opiskeluoikeusjaksot ?? [];
    const viimeisin = [...jaksot].sort((a, b) => (a.alku ?? "").localeCompare(b.alku ?? "")).at(-1);
    if (viimeisin?.tila?.koodiarvo === "mitatoity") continue;

    for (const suoritus of oo.suoritukset ?? []) {
      const km = suoritus.koulutusmoduuli;
      const kaikkiOsat = suoritus.osasuoritukset ?? [];
      const diaarinumero = km?.perusteenDiaarinumero ?? null;
      const koulutuskoodi = km?.tunniste?.koodiarvo ?? null;
      let suoritukset: YtoSuoritusRyhma[];

      if (tyyppi === "ammatillinenkoulutus") {
        if (!ehdot.onPerustutkinto(km?.koulutustyyppi?.koodiarvo ?? "")) continue;
        if (ehdot.onKohdetutkinto(diaarinumero, koulutuskoodi)) continue;
        suoritukset = kaikkiOsat.filter(onYtoTutkinnonOsa).map(ryhma);
      } else {
        suoritukset = kaikkiOsat.map(ryhma);
      }

      if (suoritukset.length === 0) continue;

      const vahvistusvuosi = vuosiOf(suoritus.vahvistus?.päivä) ?? vuosiOf(oo.päättymispäivä);
      const valmistui = Boolean(suoritus.vahvistus) && vahvistusvuosi != null;
      lahteet.push({
        tyyppi: tyyppi === "lukiokoulutus" ? "lukio" : "ammatillinen_pt",
        nimi: km?.perusteenNimi?.fi ?? km?.tunniste?.nimi?.fi ?? null,
        diaarinumero,
        koulutuskoodi,
        valmistui,
        valmistumisvuosi: valmistui ? vahvistusvuosi : null,
        aloittamisvuosi: aloittamisvuosi(oo, suoritus),
        suoritukset,
      });
    }
  }

  return lahteet;
}

function aloittamisvuosi(
  oo: { alkamispäivä?: string; tila?: { opiskeluoikeusjaksot?: { alku?: string }[] } },
  suoritus: KoskiSuoritus,
): number | null {
  const jaksot = oo.tila?.opiskeluoikeusjaksot ?? [];
  const eka = [...jaksot].sort((a, b) => (a.alku ?? "").localeCompare(b.alku ?? "")).at(0);
  return vuosiOf(oo.alkamispäivä) ?? vuosiOf(suoritus?.alkamispäivä) ?? vuosiOf(eka?.alku) ?? null;
}
