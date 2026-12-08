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

import type { LlmTestErrorCode } from "@ostu/models";

/**
 * OpenAI/LangChain-SDK:n viesti, kun `apiKey` on tyhjä eikä ympäristömuuttujaakaan
 * ole. Hallinta-UI:ssa avainta ei aseteta envistä, joten raaka SDK-teksti
 * (`OPENAI_API_KEY` jne.) on käyttäjälle harhaanjohtava.
 */
const PUUTTUVAT_TUNNUKSET_RE = /missing credentials/i;

/** Onko API-avain tyhjä (trimattu)? */
export function apiAvainPuuttuu(apiKey: string): boolean {
  return apiKey.trim() === "";
}

/**
 * Tunnistaa testikutsun tunnetun virheen SDK-/poikkeusviestistä.
 * Palauttaa `undefined`, jos viestiä ei osata kartoittaa — tällöin UI näyttää
 * alkuperäisen teknisen tekstin.
 */
export function tunnistaLlmTestivirhe(message: string): LlmTestErrorCode | undefined {
  if (PUUTTUVAT_TUNNUKSET_RE.test(message)) return "missing_api_key";
  return undefined;
}
