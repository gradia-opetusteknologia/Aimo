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
 * Haastatteluviestin pituusraja palvelimella: sama raja kuin käyttöliittymän
 * syötekentässä, jottei kielimallille voi lähettää rajatonta syötettä
 * käyttöliittymän ohi.
 */

import { MAX_VIESTI_PITUUS, VastaaKysymykseenRequest } from "@ostu/models";
import { describe, expect, it } from "vitest";

describe("VastaaKysymykseenRequest", () => {
  const rajalla = "a".repeat(MAX_VIESTI_PITUUS);
  const yli = "a".repeat(MAX_VIESTI_PITUUS + 1);

  it("hyväksyy rajan pituisen viestin molemmissa muodoissa", () => {
    expect(VastaaKysymykseenRequest.safeParse({ viesti: rajalla }).success).toBe(true);
    expect(VastaaKysymykseenRequest.safeParse({ viesti: { viesti: rajalla } }).success).toBe(true);
  });

  it("hylkää rajaa pidemmän viestin molemmissa muodoissa", () => {
    expect(VastaaKysymykseenRequest.safeParse({ viesti: yli }).success).toBe(false);
    expect(VastaaKysymykseenRequest.safeParse({ viesti: { viesti: yli } }).success).toBe(false);
  });
});
