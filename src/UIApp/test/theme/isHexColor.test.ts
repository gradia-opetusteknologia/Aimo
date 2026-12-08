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
import { isHexColor } from "../../server/themeConfig";

describe("isHexColor (teeman värivalidointi)", () => {
  it("hyväksyy kelvolliset #rrggbb- ja #rgb-värit", () => {
    for (const value of ["#ffffff", "#000000", "#1a2b3c", "#fff", "#0A0", "#AbCdEf"]) {
      expect(isHexColor(value)).toBe(true);
    }
  });

  it("hylkää virheelliset väriarvot", () => {
    for (const value of [
      "ffffff", // ei #-etuliitettä
      "#ff", // liian lyhyt
      "#ffff", // 4 merkkiä
      "#12345", // 5 merkkiä
      "#1234567", // 7 merkkiä
      "#fffffg", // g ei ole heksa
      "rgb(0,0,0)",
      "red",
      "",
      "#",
    ]) {
      expect(isHexColor(value)).toBe(false);
    }
  });
});
