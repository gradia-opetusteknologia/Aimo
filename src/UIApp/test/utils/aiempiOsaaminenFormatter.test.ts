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
 * Peruskoulun muotoilu aiemman osaamisen listalle. Sama muotoilija palvelee
 * yhteenvetonäkymää, raporttinäkymää ja PDF:ää, joten se testataan puhtaana
 * funktiona ilman komponenttirenderöintiä.
 */

import type { Kenttametatiedot } from "@ostu/models";
import { describe, expect, it } from "vitest";
import {
  haeMuotoiltuPeruskoulu,
  haeMuotoiltuUlkomaanPeruskoulu,
} from "~/utils/aiempiOsaaminenFormatter";

/** Identiteettistubi, jotta testit eivät sido käännöstekstejä. */
const t = (key: string) => key;

describe("haeMuotoiltuPeruskoulu — suoritettu perusopetus näytetään", () => {
  it("valmistunut Suomessa: otsikko sisältää valmistumisvuoden", () => {
    const kohta = haeMuotoiltuPeruskoulu(
      { status: "valmistunut", valmistumisvuosi: 2015, suoritettuSuomessa: true },
      t,
    );
    expect(kohta).not.toBeNull();
    expect(kohta?.title).toBe("yhteenveto.perusopetusLabel, 2015");
    expect(kohta?.lines).toEqual(["yhteenveto.perusopetusValmistunut"]);
  });

  it("osittain suoritettu: näytetään ilman vuotta", () => {
    const kohta = haeMuotoiltuPeruskoulu(
      { status: "osittain_tai_epavarma", valmistumisvuosi: null, suoritettuSuomessa: true },
      t,
    );
    expect(kohta?.title).toBe("yhteenveto.perusopetusLabel");
    expect(kohta?.lines).toEqual(["yhteenveto.perusopetusOsittain"]);
  });

  it("tuntematon suorituspaikka luetaan kotimaan listalle", () => {
    const kohta = haeMuotoiltuPeruskoulu(
      { status: "valmistunut", valmistumisvuosi: 2015, suoritettuSuomessa: null },
      t,
    );
    expect(kohta).not.toBeNull();
  });

  it("Oma opintopolku -lähde merkitään, kun kaikki kentät ovat tuotuja", () => {
    const paivitetty_at = "2026-01-01T00:00:00.000Z";
    const meta: Kenttametatiedot = {
      "opinnot.perusKoulu.status": {
        lahde: "opintopolku",
        paivitetty_at,
        tuotuArvo: "valmistunut",
      },
      "opinnot.perusKoulu.valmistumisvuosi": {
        lahde: "opintopolku",
        paivitetty_at,
        tuotuArvo: 2015,
      },
    };
    const kohta = haeMuotoiltuPeruskoulu(
      { status: "valmistunut", valmistumisvuosi: 2015, suoritettuSuomessa: true },
      t,
      meta,
    );
    expect(kohta?.lahde).toBe("opintopolku");
  });
});

describe("haeMuotoiltuPeruskoulu — suorittamatonta perusopetusta ei listata opintona", () => {
  it("'ei_kaynyt' ei tuota kohtaa", () => {
    const kohta = haeMuotoiltuPeruskoulu(
      { status: "ei_kaynyt", valmistumisvuosi: null, suoritettuSuomessa: null },
      t,
    );
    expect(kohta).toBeNull();
  });

  it("puuttuva status ei tuota kohtaa (esim. Oma opintopolku ilman perusopetusta)", () => {
    const kohta = haeMuotoiltuPeruskoulu({ valmistumisvuosi: null }, t);
    expect(kohta).toBeNull();
  });

  it("puuttuva perusKoulu-objekti ei tuota kohtaa", () => {
    expect(haeMuotoiltuPeruskoulu(undefined, t)).toBeNull();
    expect(haeMuotoiltuPeruskoulu(null, t)).toBeNull();
  });
});

describe("haeMuotoiltuUlkomaanPeruskoulu — työnjako kotimaan listan kanssa", () => {
  it("ulkomailla suoritettu kuuluu vain ulkomaan listalle", () => {
    const perusKoulu = {
      status: "valmistunut",
      valmistumisvuosi: 2015,
      suoritettuSuomessa: false,
    };
    expect(haeMuotoiltuPeruskoulu(perusKoulu, t)).toBeNull();
    expect(haeMuotoiltuUlkomaanPeruskoulu(perusKoulu, t)?.title).toBe(
      "yhteenveto.perusopetusLabel, 2015",
    );
  });

  it("Suomessa suoritettu ei kuulu ulkomaan listalle", () => {
    const kohta = haeMuotoiltuUlkomaanPeruskoulu(
      { status: "valmistunut", valmistumisvuosi: 2015, suoritettuSuomessa: true },
      t,
    );
    expect(kohta).toBeNull();
  });

  it("'ei_kaynyt' ei tuota kohtaa myöskään ulkomaan listalle", () => {
    const kohta = haeMuotoiltuUlkomaanPeruskoulu(
      { status: "ei_kaynyt", valmistumisvuosi: null, suoritettuSuomessa: false },
      t,
    );
    expect(kohta).toBeNull();
  });
});
