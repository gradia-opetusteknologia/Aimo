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
 * Skenaariofabriikit YTO-sääntötesteille.
 *
 * Testit rakennetaan OPH:n kynnysarvojen ympärille (8 op äidinkieltä, 3 osp
 * vierasta kieltä) eikä satunnaisdatasta: sääntömoottorin arvo on juuri siinä,
 * että se osuu kynnyksen oikealle puolelle. Fabriikit tuottavat suoraan
 * `YtoLahde`-rakenteita, joten sääntöjä voi testata ilman Koski-JSONia.
 */

import { YtoLahde, type YtoSuoritusRivi, type YtoSuoritusRyhma } from "@ostu/models";

export interface ModuuliSyote {
  koodi: string;
  laajuus?: number;
  /** Oletus `true`: OPH:n taulukot koskevat pakollisia opintoja. */
  pakollinen?: boolean;
  /** Oletus `"8"`. Anna `"S"` testataksesi numeerisuusvaatimusta (OP2). */
  arvosana?: string;
  hyvaksytty?: boolean;
}

export interface OppiaineSyote {
  koodi: string;
  kieli?: string;
  oppimaara?: string;
  laajuus?: number;
  moduulit?: ModuuliSyote[];
}

/** Lukion moduuli/kurssi. `yksikko` erottaa LOPS 2019:n opintopisteet kursseista. */
export function moduuli(syote: ModuuliSyote, yksikko: "op" | "kurssi" = "op"): YtoSuoritusRivi {
  return {
    koodi: syote.koodi,
    koodisto: yksikko === "op" ? "moduulikoodistolops2021" : "lukionkurssit",
    laajuus: syote.laajuus ?? 1,
    laajuusYksikko: yksikko,
    pakollinen: syote.pakollinen ?? true,
    arvosana: syote.arvosana ?? "8",
    hyvaksytty: syote.hyvaksytty ?? true,
  };
}

/** Sarja peräkkäisiä moduuleita, esim. `moduulisarja("ÄI", 1, 8, 1)` → ÄI1…ÄI8 à 1 op. */
export function moduulisarja(
  etuliite: string,
  alku: number,
  loppu: number,
  laajuus = 1,
): ModuuliSyote[] {
  const out: ModuuliSyote[] = [];
  for (let i = alku; i <= loppu; i++) out.push({ koodi: `${etuliite}${i}`, laajuus });
  return out;
}

export interface LukioSyote {
  diaarinumero?: string | null;
  valmistui?: boolean;
  aloittamisvuosi?: number | null;
  valmistumisvuosi?: number | null;
  yksikko?: "op" | "kurssi";
  oppiaineet: OppiaineSyote[];
}

export function lukioLahde(syote: LukioSyote): YtoLahde {
  const yksikko = syote.yksikko ?? "op";
  const valmistui = syote.valmistui ?? true;
  const suoritukset: YtoSuoritusRyhma[] = syote.oppiaineet.map((oppiaine) => {
    const osat = (oppiaine.moduulit ?? []).map((m) => moduuli(m, yksikko));
    return {
      koodi: oppiaine.koodi,
      koodisto: "koskioppiaineetyleissivistava",
      laajuus: oppiaine.laajuus ?? osat.reduce((s, m) => s + (m.laajuus ?? 0), 0),
      laajuusYksikko: yksikko,
      pakollinen: true,
      hyvaksytty: true,
      ...(oppiaine.kieli ? { kieli: oppiaine.kieli } : {}),
      ...(oppiaine.oppimaara ? { oppimaara: oppiaine.oppimaara } : {}),
      ...(osat.length > 0 ? { osat } : {}),
    };
  });

  return YtoLahde.parse({
    tyyppi: "lukio",
    nimi: "Lukion oppimäärä",
    diaarinumero: syote.diaarinumero === undefined ? "OPH-2263-2019" : syote.diaarinumero,
    koulutuskoodi: "309902",
    valmistui,
    valmistumisvuosi: valmistui ? (syote.valmistumisvuosi ?? 2024) : null,
    aloittamisvuosi: syote.aloittamisvuosi ?? 2021,
    suoritukset,
  });
}

export interface OsaAlueSyote {
  koodi: string;
  laajuus?: number | null;
  pakollinen?: boolean;
  arvosana?: string;
  hyvaksytty?: boolean;
}

export interface PtSyote {
  diaarinumero?: string | null;
  valmistui?: boolean;
  aloittamisvuosi?: number | null;
  valmistumisvuosi?: number | null;
  osaAlueet: OsaAlueSyote[];
}

/**
 * Aiempi ammatillinen perustutkinto. Osa-alueet niputetaan yhden tutkinnon osan
 * alle; sääntömoottori litistää tason joka tapauksessa, eikä OPH:n taulukko
 * riipu siitä minkä tutkinnon osan alla osa-alue on.
 */
export function ptLahde(syote: PtSyote): YtoLahde {
  const valmistui = syote.valmistui ?? true;
  const osat: YtoSuoritusRivi[] = syote.osaAlueet.map((osaAlue) => ({
    koodi: osaAlue.koodi,
    koodisto: "ammatillisenoppiaineet",
    laajuus: osaAlue.laajuus === undefined ? 1 : osaAlue.laajuus,
    laajuusYksikko: "osp",
    ...(osaAlue.pakollinen === undefined ? {} : { pakollinen: osaAlue.pakollinen }),
    arvosana: osaAlue.arvosana ?? "3",
    hyvaksytty: osaAlue.hyvaksytty ?? true,
  }));

  return YtoLahde.parse({
    tyyppi: "ammatillinen_pt",
    nimi: "Aiempi perustutkinto",
    diaarinumero: syote.diaarinumero === undefined ? "OPH-2697-2017" : syote.diaarinumero,
    koulutuskoodi: "331101",
    valmistui,
    valmistumisvuosi: valmistui ? (syote.valmistumisvuosi ?? 2022) : null,
    aloittamisvuosi: syote.aloittamisvuosi ?? 2019,
    suoritukset: [
      {
        koodi: "400012",
        koodisto: "tutkinnonosat",
        nimi: "Yhteiset tutkinnon osat",
        laajuusYksikko: "osp",
        pakollinen: true,
        hyvaksytty: true,
        osat,
      },
    ],
  });
}

/** Kaikki 2018–2026 rakenteen osa-alueet pakollisine laajuuksineen. */
export const PT_2018_TAYDET: OsaAlueSyote[] = [
  { koodi: "VVAI22", laajuus: 4 },
  { koodi: "VVTK", laajuus: 1 },
  { koodi: "VVVK", laajuus: 3 },
  { koodi: "VVTD", laajuus: 2 },
  { koodi: "VVTL", laajuus: 1 },
  { koodi: "MLMA", laajuus: 4 },
  { koodi: "MLFK", laajuus: 2 },
  { koodi: "YTYK", laajuus: 2 },
  { koodi: "YTTT", laajuus: 2 },
  { koodi: "YTOU", laajuus: 1 },
  { koodi: "YTYY", laajuus: 1 },
  { koodi: "YTTH", laajuus: 2 },
  { koodi: "YTKK", laajuus: 1 },
];

/** Kaikki 2015–2018 rakenteen pakolliset osa-alueet laajuuksineen. */
export const PT_2015_TAYDET: OsaAlueSyote[] = [
  { koodi: "AI", laajuus: 5 },
  { koodi: "TK1", laajuus: 1 },
  { koodi: "VK", laajuus: 2 },
  { koodi: "MA", laajuus: 3 },
  { koodi: "FK", laajuus: 2 },
  { koodi: "TVT", laajuus: 1 },
  { koodi: "YKT", laajuus: 1 },
  { koodi: "TET", laajuus: 1 },
  { koodi: "YYT", laajuus: 1 },
  { koodi: "TYT", laajuus: 2 },
];

/** Lukion pakolliset opinnot LOPS 2019:n mukaan, kaikki OPH:n kynnykset täynnä. */
export function lops2019TaydetOppiaineet(): OppiaineSyote[] {
  return [
    { koodi: "AI", kieli: "AI1", moduulit: moduulisarja("ÄI", 1, 8) },
    { koodi: "B1", kieli: "SV", moduulit: moduulisarja("RUB1", 1, 2) },
    { koodi: "A", kieli: "EN", moduulit: moduulisarja("ENA", 1, 6) },
    { koodi: "MU", moduulit: [{ koodi: "MU1", laajuus: 2 }] },
    {
      koodi: "MA",
      oppimaara: "MAB",
      moduulit: [{ koodi: "MAY1", laajuus: 2 }, ...moduulisarja("MAB", 2, 4, 2)],
    },
    { koodi: "FY", moduulit: moduulisarja("FY", 1, 2) },
    { koodi: "KE", moduulit: moduulisarja("KE", 1, 2) },
    { koodi: "YH", moduulit: moduulisarja("YH", 1, 3, 2) },
    { koodi: "OP", moduulit: [{ koodi: "OP2", laajuus: 2, arvosana: "8" }] },
    { koodi: "LI", moduulit: moduulisarja("LI", 1, 2, 2) },
    { koodi: "TE", moduulit: [{ koodi: "TE1", laajuus: 2 }] },
    { koodi: "BI", moduulit: [{ koodi: "BI3", laajuus: 2 }] },
    {
      koodi: "GE",
      moduulit: [
        { koodi: "GE1", laajuus: 2 },
        { koodi: "GE3", laajuus: 2, pakollinen: false },
      ],
    },
  ];
}
