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
 * Assistentin (LLM:n tuottaman) chat-viesti-HTML:n sanitointi ennen kuin se
 * lähetetään selaimeen ja renderöidään `dangerouslySetInnerHTML`:llä.
 *
 * Kielimallia ohjeistetaan tuottamaan vain rajattu joukko muotoilutageja, mutta
 * promptin injektio voisi saada sen tuottamaan muutakin HTML:ää. Tuotannon CSP
 * estää skriptien suorituksen, mutta HTML-injektio (esim. phishing-linkit)
 * jäisi muuten mahdolliseksi — siksi sisältö pelkistetään tässä allowlistiin.
 *
 * **Linkkejä ei sallita** (`<a>` ei ole allowlistissä): linkin teksti säilyy,
 * mutta itse tagi poistetaan, joten viestissä ei voi olla klikattavia linkkejä.
 */

import sanitizeHtml from "sanitize-html";

/** Sallitut muotoilutagit assistentin viestissä (vastaa LLM-promptin ohjeita). */
export const CHAT_ALLOWED_TAGS = ["p", "br", "ul", "ol", "li", "strong", "b", "em", "i"] as const;

const chatSanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [...CHAT_ALLOWED_TAGS],
  // Ei sallittuja attribuutteja → ei href/src/style/on*-tapahtumakäsittelijöitä.
  allowedAttributes: {},
  // Kielletyt tagit (esim. <a>, <script>, <img>) poistetaan, mutta niiden
  // tekstisisältö säilytetään (ei hiljaista koko viestin katoamista).
  disallowedTagsMode: "discard",
};

/** Sanitoi yhden assistentin viestin HTML:n allowlistiin (ilman linkkejä). */
export function sanitizeChatHtml(html: string): string {
  if (typeof html !== "string" || html.trim() === "") return "";
  return sanitizeHtml(html, chatSanitizeOptions);
}

/**
 * Sanitoi listan viestejä: vain `assistant`-roolin viestit sanitoidaan, koska
 * vain ne renderöidään HTML:nä. Käyttäjän viestit renderöidään tekstinä, joten
 * ne jätetään koskemattomiksi.
 */
export function sanitizeViestit<T extends { role?: string; viesti?: string }>(viestit: T[]): T[] {
  if (!Array.isArray(viestit)) return viestit;
  return viestit.map((v) =>
    v?.role === "assistant" && typeof v.viesti === "string"
      ? { ...v, viesti: sanitizeChatHtml(v.viesti) }
      : v,
  );
}
