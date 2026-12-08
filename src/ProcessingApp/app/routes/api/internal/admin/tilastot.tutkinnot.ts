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

import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { haeSaatavillaOlevatTutkinnot } from "../../../../services/statisticsQueryService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/**
 * `GET /api/internal/admin/tilastot/tutkinnot` → tilastonäkymän tutkinnon
 * valintalista (tutkinnot joilla on valmiita haastatteluja). Sisäverkkokutsu;
 * pääkäyttäjävaltuutus tehdään UIApp:ssa.
 */
export const Route = createFileRoute("/api/internal/admin/tilastot/tutkinnot")({
  server: { handlers: { GET: () => loader() } },
});

async function loader() {
  try {
    const result = await haeSaatavillaOlevatTutkinnot();
    return new Response(JSON.stringify(result), { status: 200, headers: NO_STORE });
  } catch (e) {
    logger.error("admin/tilastot/tutkinnot GET failed:", (e as Error)?.message);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: NO_STORE,
    });
  }
}
