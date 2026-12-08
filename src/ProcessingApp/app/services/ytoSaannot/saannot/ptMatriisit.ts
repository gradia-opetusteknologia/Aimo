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
 * OPH-3887-2026 liite 3 ja liite 4: pakollisten osaamistavoitteiden vastaavuus
 * aiemmin suoritetun ammatillisen perustutkinnon YTO-osa-alueista.
 *
 * Lähdesarakkeiden `koodit` ovat Koodistopalvelun `ammatillisenoppiaineet`-
 * koodeja sellaisina kuin ne esiintyvät Koski-datassa:
 *   - 2018–2026: `VVAI22`, `VVTK`, `VVVK`, `VVTD`, `VVTL`, `MLMA`, `MLFK`,
 *     `YTYK`, `YTTT`, `YTOU`, `YTYY`, `YTTH`, `YTKK`
 *   - 2015–2018: `AI`, `TK1`, `VK`, `MA`, `FK`, `TVT`, `YKT`, `TET`, `YYT`, `TYT`
 *
 * Äidinkielellä on kielikohtaisia variantteja (`VVAI22` = suomi, `VVAI23` = ruotsi
 * jne.), joten sen koodi annetaan etuliitehakuna `VVAI*`.
 */

import type { PtMatriisi } from "../tyypit";

/**
 * Liite 3: aiempi perustutkinto (2015–2026) → 1.8.2026 alkaen voimaan tulevat perusteet.
 *
 * Puhtaat kaksi palloa (ei tähteä) lähteestä 2018–2026: äidinkieli, matematiikka
 * ja fysikaaliset/kemialliset ilmiöt. Kaikilla muilla riveillä taulukossa lukee
 * "Osaamisen vastaavuus puuttuu …" tai "Ei vastaavuutta".
 */
export const LIITE3_PT_2026: PtMatriisi = {
  id: "liite3",
  kohdeKausi: "2026",
  lahde: "ammatillinen_pt",
  saannot: [
    {
      osaAlueId: "VV_AI",
      lahteet: {
        // "Viestintä ja vuorovaikutus äidinkielellä (4 osp)" / "Äidinkieli (5 osp)"
        "2018-2026": { tila: "taysi", koodit: ["VVAI*"], osp: 4 },
        "2015-2018": { tila: "taysi", koodit: ["AI"], osp: 5 },
      },
    },
    {
      osaAlueId: "VV_RU",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["VVTK"], osp: 1 },
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["TK1"], osp: 1 },
      },
    },
    {
      osaAlueId: "VV_VK",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["VVVK"], osp: 3 },
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["VK"], osp: 2 },
      },
    },
    {
      osaAlueId: "VV_DIGI",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["VVTD"], osp: 2 },
        "2015-2018": { tila: "ei_vastaavuutta" },
      },
    },
    {
      osaAlueId: "VV_TAIDE",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["VVTL"], osp: 1 },
        "2015-2018": { tila: "ei_vastaavuutta" },
      },
    },
    {
      osaAlueId: "ML_MA",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["MLMA"], osp: 4 },
        // "Matematiikka — Osaamisen vastaavuus puuttuu talousmatematiikasta."
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["MA"], osp: 3 },
      },
    },
    {
      osaAlueId: "ML_FYKE",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["MLFK"], osp: 2 },
        "2015-2018": { tila: "taysi", koodit: ["FK"], osp: 2 },
      },
    },
    {
      osaAlueId: "YT_YK",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["YTYK"], osp: 2 },
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["YKT"], osp: 1 },
      },
    },
    {
      osaAlueId: "YT_TT",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["YTTT"], osp: 2 },
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["TET"], osp: 1 },
      },
    },
    {
      osaAlueId: "YT_OU",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["YTOU"], osp: 1 },
        "2015-2018": { tila: "ei_vastaavuutta" },
      },
    },
    {
      osaAlueId: "YT_YY",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["YTYY"], osp: 1 },
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["YYT"], osp: 1 },
      },
    },
    {
      osaAlueId: "YT_TH",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["YTTH"], osp: 2 },
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["TYT"], osp: 2 },
      },
    },
    {
      osaAlueId: "YT_KK",
      lahteet: {
        "2018-2026": { tila: "vastaavuus_puuttuu", koodit: ["YTKK"], osp: 1 },
        "2015-2018": { tila: "ei_vastaavuutta" },
      },
    },
  ],
};

/**
 * Liite 4: aiempi perustutkinto (2015–2018) → 1.8.2018–31.7.2026 voimassa olleet perusteet.
 *
 * Taulukossa on vain yksi lähdesarake (2015–2018). Lähde 2018–2026 on
 * kohderakenteen kanssa identtinen, joten se merkitään suoraan täydeksi
 * vastaavuudeksi — OPH:n taulukkoa ei tähän tarvita.
 */
export const LIITE4_PT_2018: PtMatriisi = {
  id: "liite4",
  kohdeKausi: "2018",
  lahde: "ammatillinen_pt",
  saannot: [
    {
      osaAlueId: "VV_AI",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["VVAI*"], osp: 4 },
        "2015-2018": { tila: "taysi", koodit: ["AI"], osp: 5 },
      },
    },
    {
      osaAlueId: "VV_RU",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["VVTK"], osp: 1 },
        "2015-2018": { tila: "taysi", koodit: ["TK1"], osp: 1 },
      },
    },
    {
      osaAlueId: "VV_VK",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["VVVK"], osp: 3 },
        "2015-2018": { tila: "taysi", koodit: ["VK"], osp: 2 },
      },
    },
    {
      osaAlueId: "VV_DIGI",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["VVTD"], osp: 2 },
        // "Tieto- ja viestintätekniikka sekä sen hyödyntäminen — Osaamisen
        // vastaavuus puuttuu digitaalisten palveluiden ja laitteiden
        // vastuullisesta ja turvallisesta käytöstä."
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["TVT"], osp: 1 },
      },
    },
    {
      osaAlueId: "VV_TAIDE",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["VVTL"], osp: 1 },
        "2015-2018": { tila: "ei_vastaavuutta" },
      },
    },
    {
      osaAlueId: "ML_MA",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["MLMA"], osp: 4 },
        "2015-2018": { tila: "vastaavuus_puuttuu", koodit: ["MA"], osp: 3 },
      },
    },
    {
      osaAlueId: "ML_FYKE",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["MLFK"], osp: 2 },
        "2015-2018": { tila: "taysi", koodit: ["FK"], osp: 2 },
      },
    },
    {
      osaAlueId: "YT_YK",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["YTYK"], osp: 2 },
        "2015-2018": { tila: "taysi", koodit: ["YKT"], osp: 1 },
      },
    },
    {
      osaAlueId: "YT_TT",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["YTTT"], osp: 2 },
        "2015-2018": { tila: "taysi", koodit: ["TET"], osp: 1 },
      },
    },
    {
      osaAlueId: "YT_OU",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["YTOU"], osp: 1 },
        "2015-2018": { tila: "ei_vastaavuutta" },
      },
    },
    {
      osaAlueId: "YT_YY",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["YTYY"], osp: 1 },
        "2015-2018": { tila: "taysi", koodit: ["YYT"], osp: 1 },
      },
    },
    {
      osaAlueId: "YT_TH",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["YTTH"], osp: 2 },
        "2015-2018": { tila: "taysi", koodit: ["TYT"], osp: 2 },
      },
    },
    {
      osaAlueId: "YT_KK",
      lahteet: {
        "2018-2026": { tila: "taysi", koodit: ["YTKK"], osp: 1 },
        "2015-2018": { tila: "ei_vastaavuutta" },
      },
    },
  ],
};
