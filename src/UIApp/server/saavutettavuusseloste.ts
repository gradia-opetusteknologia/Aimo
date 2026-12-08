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
 * Saavutettavuusselosteen HTML:n validointi ja sanitointi. Sisältö
 * tallennetaan tietokantaan (ProcessingApp), joten tämä moduuli EI enää lue
 * HJSON-tiedostoa; se tarjoaa vain UIApp:n tallennuspolun (BFF) käyttämät
 * sanitointi-/validointiapurit, joita kutsutaan ennen sisällön lähettämistä
 * ProcessingAppille.
 */

import sanitizeHtml from "sanitize-html";

/** Sallitut HTML-tagit saavutettavuusselosteessa. */
export const ACCESSIBILITY_ALLOWED_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "p",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "br",
  "a",
] as const;

const ALLOWED_TAGS = new Set<string>(ACCESSIBILITY_ALLOWED_TAGS);

const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [...ALLOWED_TAGS],
  allowedAttributes: {
    a: ["href", "target", "rel"],
  },
  allowedSchemes: ["https", "mailto"],
  transformTags: {
    // Pakota `rel="noopener"` (ja `noreferrer`) `target="_blank"`
    // -linkeille, jotta uudessa välilehdessä avautuva sivu ei pääse käsiksi
    // avaajaikkunaan (reverse tabnabbing).
    a: (tagName, attribs) => {
      if ((attribs.target || "").toLowerCase() === "_blank") {
        const tokens = new Set((attribs.rel || "").split(/\s+/).filter(Boolean));
        tokens.add("noopener");
        tokens.add("noreferrer");
        attribs.rel = [...tokens].join(" ");
      }
      return { tagName, attribs };
    },
  },
};

/**
 * Validointivirhe: sisältö sisältää kiellettyjä tageja tai attribuutteja.
 * Erotetaan tavallisista virheistä, jotta tallennuspolku voi palauttaa
 * käyttäjälle näytettävän kenttäkohtaisen virheviestin (vs. 500).
 */
export class AccessibilityHtmlValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccessibilityHtmlValidationError";
  }
}

/**
 * Validoi ja sanitoi yhden kielen saavutettavuusseloste-HTML:n.
 *
 * - Tyhjä (tai pelkkää whitespacea oleva) merkkijono on sallittu ja palautuu
 *   tyhjänä merkkijonona (kieli voidaan jättää määrittämättä).
 * - Jos sisällössä on kiellettyjä tageja tai vaarallisia attribuutteja
 *   (`on*`-tapahtumat, `style`), heitetään {@link AccessibilityHtmlValidationError}
 *   selkeällä viestillä sen sijaan, että sisältö hiljaisesti riisuttaisiin.
 * - Muutoin sisältö sanitoidaan (sallitut tagit/attribuutit, `https`/`mailto`,
 *   `rel="noopener"` `_blank`-linkeille).
 *
 * @throws {AccessibilityHtmlValidationError} jos HTML sisältää kiellettyä sisältöä
 */
export function sanitizeAccessibilityHtml(html: string): string {
  if (typeof html !== "string") {
    throw new AccessibilityHtmlValidationError("Sisällön tulee olla merkkijono.");
  }
  if (html.trim() === "") return "";

  const tagPattern = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;
  const disallowed = new Set<string>();
  for (const match of html.matchAll(tagPattern)) {
    const tag = match[1].toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) disallowed.add(`<${tag}>`);
  }

  const attrPattern = /\s(on\w+|style)\s*=/gi;
  const badAttrs = new Set<string>();
  for (const match of html.matchAll(attrPattern)) {
    badAttrs.add(match[1].toLowerCase());
  }

  if (disallowed.size > 0 || badAttrs.size > 0) {
    const details = [
      disallowed.size > 0 ? `kielletyt tagit: ${[...disallowed].join(", ")}` : "",
      badAttrs.size > 0 ? `kielletyt attribuutit: ${[...badAttrs].join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("; ");

    throw new AccessibilityHtmlValidationError(
      `Sisältö sisältää kiellettyä HTML:ää (${details}). ` +
        `Sallitut tagit: ${[...ALLOWED_TAGS].join(", ")}.`,
    );
  }

  return sanitizeHtml(html, sanitizeOptions);
}
