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

import { z } from "zod";
import { RaporttiResponse } from "./haastattelu";
import { Kieli } from "./language";

/**
 * Tietokantaan tallennettava rakenteellinen raporttisisältö.
 *
 * Käytännössä sama kuin {@link RaporttiResponse}: se sisältää lokalisoidun
 * ePerusteet-rungon (`tutkinto` + rakennepuun `LocalizedString`-nimet), LLM-
 * tuotokset (`raportti`) ja alkuperäisen kielen. Tämä mahdollistaa PDF:n
 * generoinnin valitulla kielellä ilman uutta ePerusteet- tai LLM-kutsua.
 */
export const RaporttiTallennusData = RaporttiResponse;
export type RaporttiTallennusData = z.infer<typeof RaporttiTallennusData>;

/**
 * `GET /api/internal/raportit/oma` -vastaus: valmiin raportin metatiedot ja
 * rakenteellinen sisältö ilman PDF-tavujonoa. `null`, kun raporttia
 * ei ole.
 */
export const RaporttiMeta = z.object({
  id: z.number().int(),
  kohdeTutkintoId: z.number().int(),
  kohdeOsaamisalaKoodi: z.string().nullable().optional(),
  alkuperainenKieli: Kieli,
  valmistunutAt: z.string(),
  raporttiData: RaporttiTallennusData,
});
export type RaporttiMeta = z.infer<typeof RaporttiMeta>;

export const RaporttiMetaResponse = RaporttiMeta.nullable();
export type RaporttiMetaResponse = z.infer<typeof RaporttiMetaResponse>;

/**
 * `POST /api/internal/raportit/oma` -pyynnön runko: luo raportin haastattelun
 * valmistumishetkellä. Omistaja luetaan otsakkeista. Operaatio korvaa aiemman
 * raportin ja poistaa vastaavan keskeneräisen istunnon atomisesti.
 */
export const LuoRaporttiRequest = z.object({
  kohdeTutkintoId: z.number().int(),
  kohdeProfiiliId: z.number().int().nullable().optional(),
  kohdeOsaamisalaKoodi: z.string().nullable().optional(),
  alkuperainenKieli: Kieli,
  raporttiData: RaporttiTallennusData,
});
export type LuoRaporttiRequest = z.infer<typeof LuoRaporttiRequest>;
