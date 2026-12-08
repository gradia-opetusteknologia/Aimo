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
 * OPH-3887-2026 liite 1 ja liite 2: lukiokoulutuksen pakollisten opintojen
 * sisällöllinen vastaavuus ammatillisen perustutkinnon YTO-osa-alueisiin.
 *
 * Jokainen `vaatimukset`-sarake vastaa yhtä taulukon solua. Puuttuva sarake
 * tarkoittaa *"Lukion pakollisissa opinnoissa ei ole vastaavuutta"* → 0 palloa.
 * Taulukon sanamuoto on jätetty rivikommentteihin, jotta sääntö on
 * tarkistettavissa lähdettä vasten.
 */

import type { LukioMatriisi, LukioVaatimus } from "../tyypit";

/** OPS-sarakkeet ovat samat molemmissa liitteissä. */
const OPS_SARAKKEET: LukioMatriisi["opsSarakkeet"] = [
  { id: "ops2019", diaarit: ["OPH-2263-2019"] },
  { id: "ops2015", diaarit: ["60/011/2015"] },
  { id: "ops2003", diaarit: ["33/011/2003"] },
];

/** Matematiikan yhteinen opintokokonaisuus, joka lasketaan omana vaatimuksenaan. */
const MAY1: LukioVaatimus = { tyyppi: "moduulit", koodit: ["MAY1"] };

/** "Musiikin pakollisia opintoja 2 op tai kuvataiteen pakollisia opintoja 2 op". */
const TAIDE_2019: LukioVaatimus = {
  tyyppi: "jokin",
  osat: [
    { tyyppi: "aine", aineet: ["MU"], minLaajuus: 2 },
    { tyyppi: "aine", aineet: ["KU"], minLaajuus: 2 },
  ],
};

/** "Musiikin yksi pakollinen kurssi tai kuvataiteen yksi pakollinen kurssi". */
const TAIDE_KURSSIT: LukioVaatimus = {
  tyyppi: "jokin",
  osat: [
    { tyyppi: "aine", aineet: ["MU"], minMaara: 1 },
    { tyyppi: "aine", aineet: ["KU"], minMaara: 1 },
  ],
};

/** "Liikunnan kurssi LI1 tai LI2 ja terveystiedon kurssi TE1". */
const LIIKUNTA_KURSSIT: LukioVaatimus = {
  tyyppi: "kaikki",
  osat: [
    { tyyppi: "moduulit", koodit: ["LI1", "LI2"], vahintaan: 1 },
    { tyyppi: "moduulit", koodit: ["TE1"] },
  ],
};

/** "Opinto-ohjauksen moduuli OP2 (edellyttää numeerista arvosanaa lukiosta)". */
const OPINTO_OHJAUS: LukioVaatimus = {
  tyyppi: "kaikki",
  osat: [
    { tyyppi: "moduulit", koodit: ["OP2"] },
    { tyyppi: "arvosanaNumeerinen", koodit: ["OP2"] },
  ],
};

/** Äidinkieli: 8 op pakollisia (2019) / neljä pakollista kurssia (2015, 2003). */
const AIDINKIELI_2019: LukioVaatimus = { tyyppi: "aine", aineet: ["AI"], minLaajuus: 8 };
const AIDINKIELI_KURSSIT: LukioVaatimus = { tyyppi: "aine", aineet: ["AI"], minMaara: 4 };

/** Ruotsi A- tai B1-oppimäärä: 2 op (2019) / yksi kurssi (2015, 2003). */
const RUOTSI_2019: LukioVaatimus = {
  tyyppi: "aine",
  aineet: ["A", "B1"],
  kieli: { on: ["SV"] },
  minLaajuus: 2,
};
const RUOTSI_KURSSIT: LukioVaatimus = {
  tyyppi: "aine",
  aineet: ["A", "B1"],
  kieli: { on: ["SV"] },
  minMaara: 1,
};

/** Vieras kieli A- tai B1-oppimäärä: 6 op (2019) / kolme kurssia (2015, 2003). */
const VIERAS_KIELI_2019: LukioVaatimus = {
  tyyppi: "aine",
  aineet: ["A", "B1"],
  kieli: { eiOle: ["SV"] },
  minLaajuus: 6,
};
const VIERAS_KIELI_KURSSIT: LukioVaatimus = {
  tyyppi: "aine",
  aineet: ["A", "B1"],
  kieli: { eiOle: ["SV"] },
  minMaara: 3,
};

/**
 * Matematiikka 2019: "yhteiset opinnot 2 op sekä 4 op pitkän pakollisia tai
 * 6 op lyhyen pakollisia". MAY1 (2 op) on yhteinen opintokokonaisuus, joten se
 * rajataan oppimääräkohtaisesta kertymästä pois.
 */
const MATEMATIIKKA_2019: LukioVaatimus = {
  tyyppi: "kaikki",
  osat: [
    MAY1,
    {
      tyyppi: "jokin",
      osat: [
        {
          tyyppi: "aine",
          aineet: ["MA"],
          oppimaara: ["MAA"],
          poisModuulit: ["MAY1"],
          minLaajuus: 4,
        },
        {
          tyyppi: "aine",
          aineet: ["MA"],
          oppimaara: ["MAB"],
          poisModuulit: ["MAY1"],
          minLaajuus: 6,
        },
      ],
    },
  ],
};

/** Matematiikka 2015: "MAY1 sekä MAA2–MAA10 kaksi kurssia tai MAB2–MAB6 kolme kurssia". */
const MATEMATIIKKA_2015: LukioVaatimus = {
  tyyppi: "kaikki",
  osat: [
    MAY1,
    {
      tyyppi: "jokin",
      osat: [
        { tyyppi: "aine", aineet: ["MA"], oppimaara: ["MAA"], poisModuulit: ["MAY1"], minMaara: 2 },
        { tyyppi: "aine", aineet: ["MA"], oppimaara: ["MAB"], poisModuulit: ["MAY1"], minMaara: 3 },
      ],
    },
  ],
};

/** Matematiikka 2003: "MAA1–MAA10 kolme kurssia tai MAB1–MAB6 neljä kurssia" (ei MAY1). */
const MATEMATIIKKA_2003: LukioVaatimus = {
  tyyppi: "jokin",
  osat: [
    { tyyppi: "aine", aineet: ["MA"], oppimaara: ["MAA"], minMaara: 3 },
    { tyyppi: "aine", aineet: ["MA"], oppimaara: ["MAB"], minMaara: 4 },
  ],
};

/** Fysiikka + kemia: 2 op kumpaakin (2019) / FY1 ja KE1 (2015, 2003). */
const FYKE_2019: LukioVaatimus = {
  tyyppi: "kaikki",
  osat: [
    { tyyppi: "aine", aineet: ["FY"], minLaajuus: 2 },
    { tyyppi: "aine", aineet: ["KE"], minLaajuus: 2 },
  ],
};
const FYKE_KURSSIT: LukioVaatimus = {
  tyyppi: "kaikki",
  osat: [
    { tyyppi: "moduulit", koodit: ["FY1"] },
    { tyyppi: "moduulit", koodit: ["KE1"] },
  ],
};

/** Kestävä kehitys: "Biologian moduuli BI3 ja maantieteen moduulit GE1 ja GE3". */
const KESTAVA_KEHITYS_2019: LukioVaatimus = {
  tyyppi: "moduulit",
  koodit: ["BI3", "GE1", "GE3"],
};

/**
 * Liite 1: lukio → 1.8.2026 alkaen voimaan tulevat perusteet.
 */
export const LIITE1_LUKIO_2026: LukioMatriisi = {
  id: "liite1",
  kohdeKausi: "2026",
  lahde: "lukio",
  opsSarakkeet: OPS_SARAKKEET,
  saannot: [
    {
      osaAlueId: "VV_AI",
      vaatimukset: {
        ops2019: AIDINKIELI_2019,
        ops2015: AIDINKIELI_KURSSIT,
        ops2003: AIDINKIELI_KURSSIT,
      },
    },
    {
      osaAlueId: "VV_RU",
      vaatimukset: {
        ops2019: RUOTSI_2019,
        ops2015: RUOTSI_KURSSIT,
        ops2003: RUOTSI_KURSSIT,
      },
    },
    {
      osaAlueId: "VV_VK",
      vaatimukset: {
        ops2019: VIERAS_KIELI_2019,
        ops2015: VIERAS_KIELI_KURSSIT,
        ops2003: VIERAS_KIELI_KURSSIT,
      },
    },
    // "Lukion pakollisissa opinnoissa ei ole vastaavuutta" kaikissa sarakkeissa.
    { osaAlueId: "VV_DIGI", vaatimukset: {} },
    {
      osaAlueId: "VV_TAIDE",
      vaatimukset: {
        ops2019: TAIDE_2019,
        ops2015: TAIDE_KURSSIT,
        ops2003: TAIDE_KURSSIT,
      },
    },
    {
      osaAlueId: "ML_MA",
      vaatimukset: {
        ops2019: MATEMATIIKKA_2019,
        ops2015: MATEMATIIKKA_2015,
        ops2003: MATEMATIIKKA_2003,
      },
    },
    {
      osaAlueId: "ML_FYKE",
      vaatimukset: {
        ops2019: FYKE_2019,
        ops2015: FYKE_KURSSIT,
        ops2003: FYKE_KURSSIT,
      },
    },
    {
      osaAlueId: "YT_YK",
      vaatimukset: {
        // 2019 ja 2015: YH1, YH2 ja YH3. 2003: YH1 ja YH2.
        ops2019: { tyyppi: "moduulit", koodit: ["YH1", "YH2", "YH3"] },
        ops2015: { tyyppi: "moduulit", koodit: ["YH1", "YH2", "YH3"] },
        ops2003: { tyyppi: "moduulit", koodit: ["YH1", "YH2"] },
      },
    },
    { osaAlueId: "YT_TT", vaatimukset: {} },
    {
      osaAlueId: "YT_OU",
      // 2003: "Lukion pakollisissa kursseissa ei ole vastaavuutta".
      vaatimukset: { ops2019: OPINTO_OHJAUS, ops2015: OPINTO_OHJAUS },
    },
    { osaAlueId: "YT_YY", vaatimukset: {} },
    {
      osaAlueId: "YT_TH",
      vaatimukset: {
        // 2019: "Liikunnan moduulit LI1 ja LI2 sekä terveystiedon moduuli TE1".
        ops2019: {
          tyyppi: "kaikki",
          osat: [
            { tyyppi: "moduulit", koodit: ["LI1", "LI2"] },
            { tyyppi: "moduulit", koodit: ["TE1"] },
          ],
        },
        ops2015: LIIKUNTA_KURSSIT,
        ops2003: LIIKUNTA_KURSSIT,
      },
    },
    {
      osaAlueId: "YT_KK",
      // 2015 ja 2003: "Lukion pakollisissa kursseissa ei ole vastaavuutta".
      vaatimukset: { ops2019: KESTAVA_KEHITYS_2019 },
    },
  ],
};

/**
 * Liite 2: lukio → 1.8.2018–31.7.2026 voimassa olleet perusteet.
 *
 * Erot liitteeseen 1 (vain nämä neljä riviä poikkeavat):
 *   - taide: lisäksi 1 op / yksi kurssi äidinkielen pakollisia opintoja
 *   - yhteiskunta 2019: 4 op yhteiskuntaoppia (ei nimettyjä moduuleita)
 *   - yhteiskunta 2015: YH1 ja YH2 (ei YH3)
 *   - työkyky 2019: 2 op liikuntaa ja 2 op terveystietoa (ei nimettyjä moduuleita)
 */
export const LIITE2_LUKIO_2018: LukioMatriisi = {
  id: "liite2",
  kohdeKausi: "2018",
  lahde: "lukio",
  opsSarakkeet: OPS_SARAKKEET,
  saannot: LIITE1_LUKIO_2026.saannot.map((saanto) => {
    switch (saanto.osaAlueId) {
      case "VV_TAIDE":
        return {
          osaAlueId: "VV_TAIDE",
          vaatimukset: {
            ops2019: {
              tyyppi: "kaikki",
              osat: [TAIDE_2019, { tyyppi: "aine", aineet: ["AI"], minLaajuus: 1 }],
            },
            ops2015: {
              tyyppi: "kaikki",
              osat: [TAIDE_KURSSIT, { tyyppi: "aine", aineet: ["AI"], minMaara: 1 }],
            },
            ops2003: {
              tyyppi: "kaikki",
              osat: [TAIDE_KURSSIT, { tyyppi: "aine", aineet: ["AI"], minMaara: 1 }],
            },
          },
        };
      case "YT_YK":
        return {
          osaAlueId: "YT_YK",
          vaatimukset: {
            ops2019: { tyyppi: "aine", aineet: ["YH"], minLaajuus: 4 },
            ops2015: { tyyppi: "moduulit", koodit: ["YH1", "YH2"] },
            ops2003: { tyyppi: "moduulit", koodit: ["YH1", "YH2"] },
          },
        };
      case "YT_TH":
        return {
          osaAlueId: "YT_TH",
          vaatimukset: {
            ops2019: {
              tyyppi: "kaikki",
              osat: [
                { tyyppi: "aine", aineet: ["LI"], minLaajuus: 2 },
                { tyyppi: "aine", aineet: ["TE"], minLaajuus: 2 },
              ],
            },
            ops2015: LIIKUNTA_KURSSIT,
            ops2003: LIIKUNTA_KURSSIT,
          },
        };
      default:
        return saanto;
    }
  }),
};
