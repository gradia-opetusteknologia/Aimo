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

import fs from "node:fs";
import path from "node:path";
import { logger } from "@ostu/utils";
import hjson from "hjson";
import sanitizeHtml from "sanitize-html";
import type { AccessibilityStatementData } from "~/context";

const SAAVUTETTAVUUSSELOSTE_FILENAME = "saavutettavuusseloste.hjson";

let cachedAccessibilityStatement: AccessibilityStatementData | null | undefined;

const ALLOWED_TAGS = new Set([
  "article",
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
]);

const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [...ALLOWED_TAGS],
  allowedAttributes: {
    a: ["href", "target", "rel"],
  },
  allowedSchemes: ["https", "mailto"],
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validateAndSanitizeHtml(html: string): string {
  const tagPattern = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;
  const disallowed = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(html)) !== null) {
    const tag = match[1].toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) disallowed.add(`<${tag}>`);
  }

  const attrPattern = /\s(on\w+|style)\s*=/gi;
  const badAttrs = new Set<string>();
  while ((match = attrPattern.exec(html)) !== null) {
    badAttrs.add(match[1].toLowerCase());
  }

  if (disallowed.size > 0 || badAttrs.size > 0) {
    const details = [
      disallowed.size > 0 ? `kielletyt tagit: ${[...disallowed].join(", ")}` : "",
      badAttrs.size > 0 ? `kielletyt attribuutit: ${[...badAttrs].join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("; ");

    throw new Error(
      `Saavutettavuusseloste sisältää kiellettyä HTML:ää (${details}). ` +
        `Sallitut tagit: ${[...ALLOWED_TAGS].join(", ")}`,
    );
  }

  return sanitizeHtml(html, sanitizeOptions);
}

function parseAccessibilityStatement(raw: string): AccessibilityStatementData {
  const parsed = hjson.parse(raw) as unknown;
  if (!isPlainObject(parsed)) {
    throw new Error(`${SAAVUTETTAVUUSSELOSTE_FILENAME}: juuriarvon tulee olla objekti`);
  }

  const allowedLangs = new Set(["fi", "sv", "en"]);
  const unknownLangs = Object.keys(parsed).filter((key) => !allowedLangs.has(key));
  if (unknownLangs.length > 0) {
    throw new Error(
      `${SAAVUTETTAVUUSSELOSTE_FILENAME}: tuntematon kieliavain: ${unknownLangs.join(", ")}`,
    );
  }

  const out: AccessibilityStatementData = {};
  for (const lang of Object.keys(parsed)) {
    const value = parsed[lang];
    if (typeof value !== "string" || value.trim() === "") {
      throw new Error(
        `${SAAVUTETTAVUUSSELOSTE_FILENAME}: ${lang} tulee olla ei-tyhjä HTML-merkkijono`,
      );
    }
    out[lang] = validateAndSanitizeHtml(value);
  }

  return out;
}

export function loadAccessibilityStatement(): AccessibilityStatementData | null {
  const isDev = process.env.NODE_ENV === "development";
  const statementPath = isDev
    ? path.join(process.cwd(), "public", "config", SAAVUTETTAVUUSSELOSTE_FILENAME)
    : path.join("/sharedvolume", SAAVUTETTAVUUSSELOSTE_FILENAME);

  if (!isDev && cachedAccessibilityStatement !== undefined) {
    return cachedAccessibilityStatement;
  }

  let result: AccessibilityStatementData | null = null;
  try {
    if (fs.existsSync(statementPath)) {
      const raw = fs.readFileSync(statementPath, "utf8");
      result = parseAccessibilityStatement(raw);
    }
  } catch (err) {
    throw new Error(
      `Virheellinen ${SAAVUTETTAVUUSSELOSTE_FILENAME} polussa ${statementPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!isDev) {
    cachedAccessibilityStatement = result;
  }

  return result;
}

export function logAccessibilityStatementStatus(): void {
  const statement = loadAccessibilityStatement();
  if (statement && Object.keys(statement).length > 0) {
    logger.info(`${SAAVUTETTAVUUSSELOSTE_FILENAME}: mukautettu seloste ladattu`);
  } else {
    logger.info(`${SAAVUTETTAVUUSSELOSTE_FILENAME}: ei löydy tai on tyhjä`);
  }
}
