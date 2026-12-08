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
  CANONICAL_ADMIN_PATH_PREFIX,
  getAdminPathPrefix,
  isAdminPathname,
  isValidAdminPathPrefix,
} from "~/admin/adminPathPrefix";

describe("isValidAdminPathPrefix", () => {
  it("hyväksyy sallitut prefiksit", () => {
    for (const value of ["hallinta", "admin-panel", "abc", "a1b2c3", "x".repeat(32)]) {
      expect(isValidAdminPathPrefix(value)).toBe(true);
    }
  });

  it("hylkää liian lyhyet ja liian pitkät", () => {
    expect(isValidAdminPathPrefix("ab")).toBe(false);
    expect(isValidAdminPathPrefix("x".repeat(33))).toBe(false);
  });

  it("hylkää isot kirjaimet ja erikoismerkit", () => {
    for (const value of ["Hallinta", "hallinta!", "hal linta", "hal/inta", "hallintä"]) {
      expect(isValidAdminPathPrefix(value)).toBe(false);
    }
  });

  it("hylkää yhdysmerkin alussa tai lopussa", () => {
    expect(isValidAdminPathPrefix("-hallinta")).toBe(false);
    expect(isValidAdminPathPrefix("hallinta-")).toBe(false);
  });

  it("hylkää varatut polut", () => {
    for (const reserved of [
      "api",
      "assets",
      "health",
      "favicon.ico",
      "robots.txt",
      "sitemap.xml",
      "logout",
    ]) {
      expect(isValidAdminPathPrefix(reserved)).toBe(false);
    }
  });
});

describe("isAdminPathname", () => {
  it("tunnistaa kanonisen hallintapolun riippumatta julkisesta prefiksistä", () => {
    expect(isAdminPathname(`/${CANONICAL_ADMIN_PATH_PREFIX}`, "salainen")).toBe(true);
    expect(isAdminPathname(`/${CANONICAL_ADMIN_PATH_PREFIX}/teema`, "salainen")).toBe(true);
  });

  it("tunnistaa julkisen prefiksin polut", () => {
    expect(isAdminPathname("/salainen", "salainen")).toBe(true);
    expect(isAdminPathname("/salainen/llm", "salainen")).toBe(true);
  });

  it("ei tunnista tavallisia sovelluspolkuja", () => {
    expect(isAdminPathname("/", "salainen")).toBe(false);
    expect(isAdminPathname("/raportti", "salainen")).toBe(false);
  });

  it("ei mene halpaan prefiksin osajonosta (väärä positiivinen)", () => {
    expect(isAdminPathname(`/${CANONICAL_ADMIN_PATH_PREFIX}X`, "salainen")).toBe(false);
    expect(isAdminPathname("/salainenX", "salainen")).toBe(false);
  });

  it("tyhjä julkinen prefiksi täsmää vain kanoniseen polkuun", () => {
    expect(isAdminPathname(`/${CANONICAL_ADMIN_PATH_PREFIX}`, "")).toBe(true);
    expect(isAdminPathname("/mikatahansa", "")).toBe(false);
  });
});

describe("getAdminPathPrefix", () => {
  it("palauttaa kanonisen oletuksen, kun ympäristömuuttujaa ei ole asetettu", () => {
    delete process.env.AIMO_ADMIN_PATH_PREFIX;
    // Ensimmäinen kutsu prosessissa: ei aiempaa välimuistia.
    expect(getAdminPathPrefix()).toBe(CANONICAL_ADMIN_PATH_PREFIX);
  });
});
