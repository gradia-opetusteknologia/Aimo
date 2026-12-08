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

import type { Kenttametatiedot } from "@ostu/models";
import { describe, expect, it } from "vitest";
import {
  getByPath,
  mitatoiMuokatutKentat,
} from "../../../app/services/opintopolku/kenttametatiedot";

const NYT = new Date("2026-01-01T00:00:00.000Z");

function meta(): Kenttametatiedot {
  return {
    "opinnot.koulutukset[0].tutkintoTaiPaaine": {
      lahde: "opintopolku",
      paivitetty_at: "2025-01-01T00:00:00.000Z",
      tuotuArvo: "Ravintola- ja catering-alan perustutkinto",
    },
    "opinnot.koulutukset[0].aloittamisvuosi": {
      lahde: "opintopolku",
      paivitetty_at: "2025-01-01T00:00:00.000Z",
      tuotuArvo: 2023,
    },
    "opinnot.perusKoulu.status": {
      lahde: "opintopolku",
      paivitetty_at: "2025-01-01T00:00:00.000Z",
      tuotuArvo: "valmistunut",
    },
  };
}

describe("getByPath", () => {
  const obj = {
    opinnot: { koulutukset: [{ tutkintoTaiPaaine: "X", aloittamisvuosi: 2023 }] },
  };
  it("lukee array-indeksoidun polun", () => {
    expect(getByPath(obj, "opinnot.koulutukset[0].tutkintoTaiPaaine")).toBe("X");
    expect(getByPath(obj, "opinnot.koulutukset[0].aloittamisvuosi")).toBe(2023);
  });
  it("palauttaa undefined puuttuvalle polulle", () => {
    expect(getByPath(obj, "opinnot.koulutukset[5].tutkintoTaiPaaine")).toBeUndefined();
    expect(getByPath(obj, "ei.ole")).toBeUndefined();
  });
});

describe("mitatoiMuokatutKentat", () => {
  it("muokkaamaton profiili säilyttää opintopolku-lähteen", () => {
    const profiili = {
      opinnot: {
        koulutukset: [
          { tutkintoTaiPaaine: "Ravintola- ja catering-alan perustutkinto", aloittamisvuosi: 2023 },
        ],
        perusKoulu: { status: "valmistunut" },
      },
    };
    const r = mitatoiMuokatutKentat(profiili, meta(), NYT);
    expect(r["opinnot.koulutukset[0].tutkintoTaiPaaine"].lahde).toBe("opintopolku");
    expect(r["opinnot.koulutukset[0].aloittamisvuosi"].lahde).toBe("opintopolku");
    expect(r["opinnot.perusKoulu.status"].lahde).toBe("opintopolku");
  });

  it("muokattu kenttä mitätöityy (lahde => kayttaja), muut säilyvät", () => {
    const profiili = {
      opinnot: {
        koulutukset: [{ tutkintoTaiPaaine: "Logistiikan perustutkinto", aloittamisvuosi: 2023 }],
        perusKoulu: { status: "valmistunut" },
      },
    };
    const r = mitatoiMuokatutKentat(profiili, meta(), NYT);
    expect(r["opinnot.koulutukset[0].tutkintoTaiPaaine"].lahde).toBe("kayttaja");
    expect(r["opinnot.koulutukset[0].tutkintoTaiPaaine"].paivitetty_at).toBe(NYT.toISOString());
    expect(r["opinnot.koulutukset[0].aloittamisvuosi"].lahde).toBe("opintopolku");
  });

  it("löyhä vertailu: numero vs merkkijono ei laukaise mitätöintiä", () => {
    const profiili = {
      opinnot: {
        koulutukset: [
          {
            tutkintoTaiPaaine: "Ravintola- ja catering-alan perustutkinto",
            aloittamisvuosi: "2023",
          },
        ],
        perusKoulu: { status: "valmistunut" },
      },
    };
    const r = mitatoiMuokatutKentat(profiili, meta(), NYT);
    expect(r["opinnot.koulutukset[0].aloittamisvuosi"].lahde).toBe("opintopolku");
  });

  it("poistettu kenttä (undefined) mitätöityy", () => {
    const profiili = { opinnot: { koulutukset: [{}], perusKoulu: {} } };
    const r = mitatoiMuokatutKentat(profiili, meta(), NYT);
    expect(r["opinnot.koulutukset[0].tutkintoTaiPaaine"].lahde).toBe("kayttaja");
    expect(r["opinnot.perusKoulu.status"].lahde).toBe("kayttaja");
  });

  it("kayttaja-lähteiset merkinnät säilyvät ennallaan", () => {
    const m: Kenttametatiedot = {
      "opinnot.perusKoulu.status": {
        lahde: "kayttaja",
        paivitetty_at: "2025-01-01T00:00:00.000Z",
      },
    };
    const r = mitatoiMuokatutKentat({ opinnot: { perusKoulu: { status: "valmistunut" } } }, m, NYT);
    expect(r["opinnot.perusKoulu.status"].lahde).toBe("kayttaja");
    expect(r["opinnot.perusKoulu.status"].paivitetty_at).toBe("2025-01-01T00:00:00.000Z");
  });
});
