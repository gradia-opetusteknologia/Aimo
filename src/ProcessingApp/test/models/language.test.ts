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
 * `LocalizedString`-fallback ja profiilin nimen validointi.
 *
 * Tyhjä kielikohtainen arvo tulkitaan puuttuvaksi, jotta kääntämätön kenttä
 * (esim. tutkintoprofiilin nimi ilman ruotsinnosta) putoaa suomeen sen sijaan
 * että näkyisi tyhjänä. Profiilin nimessä suomi on siksi pakollinen.
 */

import {
  ProfiilinNimi,
  resolveLocalizedString,
  resolveLocalizedStringWithMeta,
} from "@ostu/models";
import { describe, expect, it } from "vitest";

describe("resolveLocalizedString", () => {
  it("palauttaa pyydetyn kielen kun se on annettu", () => {
    expect(resolveLocalizedString({ fi: "Nimi", sv: "Namn" }, "sv")).toBe("Namn");
  });

  it("putoaa suomeen kun pyydetty kieli on tyhjä merkkijono", () => {
    expect(resolveLocalizedString({ fi: "Nimi", sv: "", en: "" }, "sv")).toBe("Nimi");
    expect(resolveLocalizedString({ fi: "Nimi", sv: "", en: "" }, "en")).toBe("Nimi");
  });

  it("ohittaa pelkkää tyhjämerkkiä sisältävän arvon", () => {
    expect(resolveLocalizedString({ fi: "Nimi", sv: "   " }, "sv")).toBe("Nimi");
  });

  it("palauttaa tyhjän merkkijonon kun mitään kieltä ei ole annettu", () => {
    expect(resolveLocalizedString({ fi: "", sv: "", en: "" }, "sv")).toBe("");
    expect(resolveLocalizedString(undefined, "fi")).toBe("");
  });
});

describe("resolveLocalizedStringWithMeta", () => {
  it("raportoi käytetyn kielen kun tyhjä arvo ohitetaan", () => {
    expect(resolveLocalizedStringWithMeta({ fi: "Nimi", sv: "" }, "sv")).toEqual({
      value: "Nimi",
      usedLang: "fi",
      fallback: true,
    });
  });

  it("ei merkitse fallbackiä kun pyydetty kieli löytyy", () => {
    expect(resolveLocalizedStringWithMeta({ fi: "Nimi", sv: "Namn" }, "sv")).toEqual({
      value: "Namn",
      usedLang: "sv",
      fallback: false,
    });
  });
});

describe("ProfiilinNimi", () => {
  it("vaatii suomenkielisen nimen", () => {
    expect(ProfiilinNimi.safeParse({ sv: "Namn" }).success).toBe(false);
    expect(ProfiilinNimi.safeParse({ fi: "   ", sv: "Namn" }).success).toBe(false);
  });

  it("hyväksyy pelkän suomenkielisen nimen", () => {
    const tulos = ProfiilinNimi.safeParse({ fi: "Tutkinnon perusteet" });
    expect(tulos.success).toBe(true);
    expect(tulos.data).toEqual({ fi: "Tutkinnon perusteet", sv: undefined, en: undefined });
  });

  it("normalisoi tyhjät käännökset undefinediksi", () => {
    const tulos = ProfiilinNimi.safeParse({ fi: "Nimi", sv: "", en: "  " });
    expect(tulos.success).toBe(true);
    expect(tulos.data?.sv).toBeUndefined();
    expect(tulos.data?.en).toBeUndefined();
  });

  it("torjuu liian pitkän nimen", () => {
    expect(ProfiilinNimi.safeParse({ fi: "a".repeat(129) }).success).toBe(false);
  });
});
