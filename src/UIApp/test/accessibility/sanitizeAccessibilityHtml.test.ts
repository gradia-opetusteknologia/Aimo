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
  AccessibilityHtmlValidationError,
  sanitizeAccessibilityHtml,
} from "../../server/saavutettavuusseloste";

describe("sanitizeAccessibilityHtml (saavutettavuusselosteen HTML-sanitointi)", () => {
  it("palauttaa tyhjän merkkijonon tyhjälle/whitespace-syötteelle", () => {
    expect(sanitizeAccessibilityHtml("")).toBe("");
    expect(sanitizeAccessibilityHtml("   \n  ")).toBe("");
  });

  it("säilyttää sallitut tagit", () => {
    const out = sanitizeAccessibilityHtml("<h1>Otsikko</h1><p>Teksti <strong>lihava</strong></p>");
    expect(out).toContain("<h1>Otsikko</h1>");
    expect(out).toContain("<strong>lihava</strong>");
  });

  it("pakottaa rel=noopener noreferrer target=_blank -linkeille (reverse tabnabbing)", () => {
    const out = sanitizeAccessibilityHtml(
      '<a href="https://example.test" target="_blank">linkki</a>',
    );
    expect(out).toContain('target="_blank"');
    expect(out).toContain("noopener");
    expect(out).toContain("noreferrer");
  });

  it("heittää validointivirheen kielletystä tagista (script)", () => {
    expect(() => sanitizeAccessibilityHtml("<script>alert(1)</script>")).toThrow(
      AccessibilityHtmlValidationError,
    );
  });

  it("heittää validointivirheen on*-tapahtumankäsittelijästä", () => {
    expect(() => sanitizeAccessibilityHtml('<p onclick="paha()">hei</p>')).toThrow(
      AccessibilityHtmlValidationError,
    );
  });

  it("heittää validointivirheen style-attribuutista", () => {
    expect(() => sanitizeAccessibilityHtml('<p style="color:red">hei</p>')).toThrow(
      AccessibilityHtmlValidationError,
    );
  });
});
