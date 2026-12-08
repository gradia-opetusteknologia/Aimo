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
import {
  invalidTutkintoIdBody,
  parseAikavali,
  parsePositiveIntParam,
  parseProfiiliId,
  parseTutkintoIdParam,
} from "../../app/services/tilastotParams";

function pyynto(query: string): Request {
  return new Request(`https://example.test/api/external/statistiikat/yhteenveto/1${query}`);
}

describe("parseAikavali", () => {
  it("hyväksyy puuttuvan aikavälin (molemmat undefined)", () => {
    const r = parseAikavali(pyynto(""));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.alku).toBeUndefined();
      expect(r.value.loppu).toBeUndefined();
    }
  });

  it("hyväksyy kelvollisen alku/loppu-välin", () => {
    const r = parseAikavali(pyynto("?alku=2026-01-01&loppu=2026-12-31"));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.alku).toBe("2026-01-01");
      expect(r.value.loppu).toBe("2026-12-31");
    }
  });

  it("hyväksyy pelkän alun", () => {
    const r = parseAikavali(pyynto("?alku=2026-01-01"));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.loppu).toBeUndefined();
  });

  it("hyväksyy yhtä suuren alun ja lopun", () => {
    const r = parseAikavali(pyynto("?alku=2026-05-05&loppu=2026-05-05"));
    expect(r.ok).toBe(true);
  });

  it("hylkää virheellisen päivämäärämuodon", () => {
    const r = parseAikavali(pyynto("?alku=2026-1-1"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/YYYY-MM-DD/);
  });

  it("hylkää ei-numeerisen päivämäärän", () => {
    expect(parseAikavali(pyynto("?loppu=eilen")).ok).toBe(false);
  });

  it("hylkää kun alku on loppua myöhemmin", () => {
    const r = parseAikavali(pyynto("?alku=2026-12-31&loppu=2026-01-01"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/myöhemmin/);
  });
});

describe("parsePositiveIntParam", () => {
  it("hyväksyy positiivisen kokonaisluvun", () => {
    expect(parsePositiveIntParam("44554")).toBe(44554);
  });

  it("hylkää ei-numeerisen arvon", () => {
    expect(parsePositiveIntParam("ei-numero")).toBeNull();
  });

  it("hylkää nollan", () => {
    expect(parsePositiveIntParam("0")).toBeNull();
  });

  it("hylkää negatiivisen (etumerkki ei läpäise regexiä)", () => {
    expect(parsePositiveIntParam("-5")).toBeNull();
  });

  it("hylkää osittain numeerisen arvon", () => {
    expect(parsePositiveIntParam("44554abc")).toBeNull();
  });

  it("hylkää tyhjän merkkijonon", () => {
    expect(parsePositiveIntParam("")).toBeNull();
  });

  it("normalisoi etunollat", () => {
    expect(parsePositiveIntParam("007")).toBe(7);
  });

  it("hylkää turvallisen kokonaisluvun ylittävän arvon", () => {
    const liianIso = "9".repeat(20);
    expect(parsePositiveIntParam(liianIso)).toBeNull();
  });
});

describe("parseTutkintoIdParam", () => {
  it("hyväksyy positiivisen kokonaisluvun", () => {
    expect(parseTutkintoIdParam("44554")).toEqual({ ok: true, value: 44554 });
  });

  it("hylkää ei-numeerisen arvon", () => {
    expect(parseTutkintoIdParam("ei-numero")).toEqual({ ok: false });
  });

  it("hylkää nollan eikä palauta arvoa 0", () => {
    expect(parseTutkintoIdParam("0")).toEqual({ ok: false });
  });

  it("hylkää osittain numeerisen arvon", () => {
    expect(parseTutkintoIdParam("44554abc")).toEqual({ ok: false });
  });
});

describe("parseProfiiliId", () => {
  it("puuttuva tai tyhjä parametri tarkoittaa ei rajausta", () => {
    expect(parseProfiiliId(pyynto(""))).toEqual({ ok: true, value: null });
    expect(parseProfiiliId(pyynto("?profiiliId="))).toEqual({ ok: true, value: null });
  });

  it("hyväksyy positiivisen kokonaisluvun", () => {
    expect(parseProfiiliId(pyynto("?alku=2026-01-01&profiiliId=12"))).toEqual({
      ok: true,
      value: 12,
    });
  });

  it("hylkää nollan, negatiivisen ja ei-numeerisen arvon", () => {
    for (const arvo of ["0", "-1", "abc", "12x"]) {
      expect(parseProfiiliId(pyynto(`?profiiliId=${arvo}`))).toEqual({
        ok: false,
        error: "Invalid profiiliId",
      });
    }
  });
});

describe("virheviestit", () => {
  it("400-vastaus on pelkkä virheviesti", () => {
    expect(JSON.parse(invalidTutkintoIdBody())).toEqual({
      error: "Invalid tutkintoId",
    });
  });
});
