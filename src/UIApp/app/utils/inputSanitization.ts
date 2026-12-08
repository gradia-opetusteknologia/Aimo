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

const SUSPICIOUS_UNICODE_REGEX = /[\u202A-\u202E\u200B-\u200F\u2060\uFEFF]/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: ohjausmerkkien poisto on tämän regexin tarkoitus
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B-\u000C\u000E-\u001F\u007F-\u009F]/g;
function stripUnicodeTagBlocks(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; ) {
    const cp = input.codePointAt(i);
    if (cp == null) break;
    const isTagBlock = cp >= 0xe0000 && cp <= 0xe007f;
    if (!isTagBlock) {
      out += String.fromCodePoint(cp);
    }
    i += cp > 0xffff ? 2 : 1;
  }
  return out;
}
/**
 * Normalisoi käyttäjän syötteen turvallisempaan ja LLM-käsittelyyn paremmin
 * sopivaan tekstimuotoon.
 *
 * Funktio poistaa HTML-tagit, epäilyttävät Unicode-ohjausmerkit, kontrollimerkit,
 * korruptoituneet surrogate-parit ja ylimääräiset välilyönnit. Tarkoitus ei ole
 * validoida sisällön merkitystä, vaan vähentää merkintätapoihin ja näkymättömiin
 * merkkeihin liittyviä ongelmia ennen tallennusta, analyysiä tai promptteihin
 * syöttämistä.
 *
 * @param input Käyttäjän vapaa tekstisyöte
 * @returns Puhdistettu yksirivinen merkkijono
 */
export function sanitizeUserInput(input: string): string {
  let text = String(input ?? "");
  try {
    text = text.normalize("NFC");
  } catch {}
  text = text.replace(/<[^>]*>/g, " ");
  text = text.replace(/[<>]/g, " ");
  text = text.replace(/[{}[\]`]/g, " ");
  text = stripUnicodeTagBlocks(text);
  text = text.replace(/[\uD800-\uDFFF]/g, "");
  text = text.replace(SUSPICIOUS_UNICODE_REGEX, "");
  text = text.replace(CONTROL_CHARS_REGEX, "");
  text = text.replace(/\s+/g, " ").trim();
  return text;
}
