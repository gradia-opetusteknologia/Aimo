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

import { describe, expect, it } from "vitest";
import { KoskiOppija } from "../../../app/services/opintopolku/koskiSchema";

/**
 * Skeematason hylkäystestit. Nämä lukitsevat rajan, jonka jälkeen
 * `jasennaJaValidoi` luokittelee Koski-vastauksen `skeema`-virheeksi: salliva
 * skeema hyväksyy puuttuvat/tuntemattomat kentät, mutta vaatii rakenteen
 * perustason (`opiskeluoikeudet[]`-lista oikeantyyppisin koodiarvoin).
 */
describe("KoskiOppija-skeema — hyväksyy minimirakenteen", () => {
  it("tyhjä opiskeluoikeudet-lista riittää", () => {
    expect(KoskiOppija.safeParse({ opiskeluoikeudet: [] }).success).toBe(true);
  });

  it("tuntemattomat kentät sallitaan (passthrough) eikä henkilö-rakennetta tulkita", () => {
    const parsed = KoskiOppija.safeParse({
      jakolinkki: { voimassaAsti: "2099-12-31", jokuUusiKentta: 1 },
      henkilö: { mitäVain: true },
      opiskeluoikeudet: [{ tyyppi: { koodiarvo: "ammatillinenkoulutus" }, tuntematonKentta: "ok" }],
    });
    expect(parsed.success).toBe(true);
  });
});

describe("KoskiOppija-skeema — hylkää rikkinäisen rakenteen ('skeema'-virhe)", () => {
  it("puuttuva opiskeluoikeudet → hylätään", () => {
    expect(KoskiOppija.safeParse({ jakolinkki: { voimassaAsti: "2099-12-31" } }).success).toBe(
      false,
    );
  });

  it("opiskeluoikeudet ei ole taulukko → hylätään", () => {
    expect(KoskiOppija.safeParse({ opiskeluoikeudet: "ei-taulukko" }).success).toBe(false);
  });

  it("koodiarvo väärää tyyppiä (numero) → hylätään", () => {
    const result = KoskiOppija.safeParse({
      opiskeluoikeudet: [{ tyyppi: { koodiarvo: 123 } }],
    });
    expect(result.success).toBe(false);
  });

  it("täysin väärä juuri (taulukko) → hylätään", () => {
    expect(KoskiOppija.safeParse([]).success).toBe(false);
    expect(KoskiOppija.safeParse(null).success).toBe(false);
  });
});
