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

import { GetAzureUsername, GetAzureUserOid } from "~/auth/authUtils";

export type EntraIdentity = {
  /** `EntraOid` (vakaa avain). */
  oid: string;
  /** `EntraUpn` (näytettävä tunniste) tai `null`. */
  upn: string | null;
};

/**
 * Lukee kirjautuneen käyttäjän Entra-tunnisteet. Palauttaa `null`, jos
 * `EntraOid` puuttuu — tällöin käyttäjäkohtaista toimintoa ei voi suorittaa.
 */
export function getEntraIdentity(request: Request): EntraIdentity | null {
  const oid = GetAzureUserOid(request);
  if (!oid) return null;
  return { oid, upn: GetAzureUsername(request) };
}

/**
 * Rakentaa otsakkeet, joilla UIApp välittää käyttäjäidentiteetin ProcessingAppin
 * sisäisille rajapinnoille. UIApp välittää raa'at Entra-tunnisteet, ja
 * ProcessingApp resolvoi niistä `AimoUserId`:n. Jos `EntraOid` puuttuu,
 * palautetaan tyhjä objekti.
 */
export function entraHeaders(request: Request): Record<string, string> {
  const id = getEntraIdentity(request);
  if (!id) return {};
  const headers: Record<string, string> = { "x-entra-oid": id.oid };
  if (id.upn) headers["x-entra-upn"] = id.upn;
  return headers;
}
