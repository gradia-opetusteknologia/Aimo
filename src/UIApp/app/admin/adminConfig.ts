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

import { getAdminPathPrefix } from "~/admin/adminPathPrefix";
import { getAdminRoleName, isAdmin, logAuthDecision } from "~/auth/authUtils";

export { getAdminPathPrefix, getAdminRoleName as getAdminRole };

/**
 * Varmistaa, että pyynnön tekijällä on pääkäyttäjärooli (`AIMO_ADMIN_ROLE`,
 * oletus `Admin`). Roolittomalle tunnistautuneelle käyttäjälle palautetaan
 * **HTTP 404** (ei 403), jottei hallintapuun olemassaolo paljastu.
 * Tunnistautumattomat käyttäjät ohjaa Easy Auth kirjautumiseen jo ennen
 * sovellusta.
 */
export function requireAdmin(request: Request): void {
  logAuthDecision(request, "requireAdmin");
  if (!isAdmin(request)) {
    throw new Response(null, { status: 404 });
  }
}
