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
import { lueApiAvainOtsakkeesta } from "../../app/services/apiAvainAuth";

function pyynto(headers: Record<string, string>): Request {
  return new Request("https://example.test/api/external/statistiikat/tutkinnot", { headers });
}

describe("lueApiAvainOtsakkeesta", () => {
  it("lukee avaimen Authorization: Bearer -otsakkeesta", () => {
    expect(lueApiAvainOtsakkeesta(pyynto({ authorization: "Bearer aimo_rk_abc" }))).toBe(
      "aimo_rk_abc",
    );
  });

  it("Bearer-skeema on kirjainkoosta riippumaton", () => {
    expect(lueApiAvainOtsakkeesta(pyynto({ authorization: "bearer aimo_rk_abc" }))).toBe(
      "aimo_rk_abc",
    );
    expect(lueApiAvainOtsakkeesta(pyynto({ authorization: "BEARER aimo_rk_abc" }))).toBe(
      "aimo_rk_abc",
    );
  });

  it("lukee avaimen X-API-Key -otsakkeesta", () => {
    expect(lueApiAvainOtsakkeesta(pyynto({ "x-api-key": "aimo_rk_xyz" }))).toBe("aimo_rk_xyz");
  });

  it("Authorization: Bearer on etusijalla X-API-Keyn yli", () => {
    const r = pyynto({ authorization: "Bearer ensisijainen", "x-api-key": "toissijainen" });
    expect(lueApiAvainOtsakkeesta(r)).toBe("ensisijainen");
  });

  it("trimmaa ympäröivät välilyönnit", () => {
    expect(lueApiAvainOtsakkeesta(pyynto({ authorization: "Bearer   aimo_rk_abc  " }))).toBe(
      "aimo_rk_abc",
    );
    expect(lueApiAvainOtsakkeesta(pyynto({ "x-api-key": "  aimo_rk_abc " }))).toBe("aimo_rk_abc");
  });

  it("palauttaa null kun otsakkeet puuttuvat", () => {
    expect(lueApiAvainOtsakkeesta(pyynto({}))).toBeNull();
  });

  it("palauttaa null kun Bearer-tunnus on tyhjä", () => {
    expect(lueApiAvainOtsakkeesta(pyynto({ authorization: "Bearer " }))).toBeNull();
  });

  it("palauttaa null kun X-API-Key on pelkkää tyhjää", () => {
    expect(lueApiAvainOtsakkeesta(pyynto({ "x-api-key": "   " }))).toBeNull();
  });

  it("ei tue muita Authorization-skeemoja (esim. Basic) → kokeilee X-API-Keytä", () => {
    expect(lueApiAvainOtsakkeesta(pyynto({ authorization: "Basic abc123" }))).toBeNull();
  });
});
