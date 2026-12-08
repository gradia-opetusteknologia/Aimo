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

import type { OpintopolkuHaeResponse, OpiskelijaProfiiliInput } from "@ostu/models";
import { OpiskelijaProfiili } from "@ostu/models";
import { describe, expect, it } from "vitest";
import {
  KASIN_TAYTETTAVAT_KENTAT,
  OPINTOPOLKU_KENTAT,
  tyhjennaTuonti,
  yhdistaTuonti,
} from "~/utils/opintopolkuTuonti";

/** Käsin täytetyt tiedot, joita tuonti ei saa hukata. */
const kasinTaytetty: OpiskelijaProfiiliInput = {
  opinnot: { perusKoulu: { valmistumisvuosi: null }, koulutukset: [] },
  opinnotUlkomailla: {
    suorittanut: true,
    opinnot: [{ tyyppi: "muu", kuvaus: "Vaihto-opinnot Saksassa" }],
  },
  luvatJaKortit: { items: [{ id: "hygieniapassi" }] },
  tyokokemus: [
    {
      tehtava: "Myyjä",
      tyonantaja: "Kauppa Oy",
      alkuKuukausi: 1,
      alkuVuosi: 2020,
      loppuKuukausi: 12,
      loppuVuosi: 2021,
    },
  ],
};

/** Tuonnin palauttama profiili, jossa on kaikki Opintopolku-lähtöiset kentät. */
const tuotu = OpiskelijaProfiili.parse({
  opinnot: {
    perusKoulu: { valmistumisvuosi: 2015 },
    koulutukset: [
      {
        tyyppi: "lukio",
        tutkintoTaiPaaine: "Lukion oppimäärä",
        valmistui: true,
        valmistumisvuosi: 2018,
        aloittamisvuosi: 2015,
        lopettamisvuosi: 2018,
      },
    ],
  },
  opinnotUlkomailla: { opinnot: [] },
  luvatJaKortit: { items: [] },
  tyokokemus: [],
  kenttametatiedot: {
    "opinnot.perusKoulu.valmistumisvuosi": {
      lahde: "opintopolku",
      paivitetty_at: "2026-08-17T09:00:00.000Z",
    },
  },
  ytoLahteet: [
    {
      tyyppi: "lukio",
      nimi: "Lukion oppimäärä",
      diaarinumero: "OPH-2263-2019",
      koulutuskoodi: null,
      valmistui: true,
      valmistumisvuosi: 2018,
      aloittamisvuosi: 2015,
      suoritukset: [
        {
          koodi: "AI",
          nimi: "Äidinkieli ja kirjallisuus",
          osat: [{ koodi: "ÄI1", nimi: "Tekstit ja vuorovaikutus", laajuus: 2, hyvaksytty: true }],
        },
      ],
    },
  ],
}) as OpintopolkuHaeResponse["profiili"];

describe("opintopolkuTuonti", () => {
  it("kenttäjako kattaa koko profiilin", () => {
    // Jos profiiliin lisätään juurikenttä, se on luokiteltava joko tuonnin
    // omistamaksi tai käsin täytettäväksi. Muuten `yhdistaTuonti` jättää sen
    // hiljaa kopioimatta – juuri niin `ytoLahteet` katosi ensimmäisellä kerralla.
    expect([...OPINTOPOLKU_KENTAT, ...KASIN_TAYTETTAVAT_KENTAT].sort()).toEqual(
      Object.keys(OpiskelijaProfiili.shape).sort(),
    );
  });

  it("tuo kaikki Opintopolku-lähtöiset kentät", () => {
    const tulos = yhdistaTuonti(kasinTaytetty, tuotu);
    for (const kentta of OPINTOPOLKU_KENTAT) {
      expect(tulos[kentta]).toEqual(tuotu[kentta]);
    }
  });

  it("tuo YTO-lähteet sääntömoottoria varten", () => {
    // Erillinen tapaus, koska lomake ei näytä `ytoLahteet`-kenttää: pelkkä
    // käyttöliittymän katselmointi ei paljasta sen katoamista.
    expect(yhdistaTuonti(kasinTaytetty, tuotu).ytoLahteet).toHaveLength(1);
  });

  it("säilyttää käsin täytetyt kentät", () => {
    const tulos = yhdistaTuonti(kasinTaytetty, tuotu);
    for (const kentta of KASIN_TAYTETTAVAT_KENTAT) {
      expect(tulos[kentta]).toEqual(kasinTaytetty[kentta]);
    }
  });

  it("tyhjennys nollaa kaikki tuodut kentät", () => {
    const tulos = tyhjennaTuonti(yhdistaTuonti(kasinTaytetty, tuotu));
    expect(tulos.opinnot).toEqual({ perusKoulu: { valmistumisvuosi: null }, koulutukset: [] });
    expect(tulos.kenttametatiedot).toBeUndefined();
    expect(tulos.ytoLahteet).toBeUndefined();
  });

  it("tyhjennys ei koske käsin täytettyihin kenttiin", () => {
    const tulos = tyhjennaTuonti(yhdistaTuonti(kasinTaytetty, tuotu));
    for (const kentta of KASIN_TAYTETTAVAT_KENTAT) {
      expect(tulos[kentta]).toEqual(kasinTaytetty[kentta]);
    }
  });
});
