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
import { haeYhteenveto } from "../../../../services/statisticsQueryService";
import { valmisteleTilastoPyynto } from "../../../../services/tilastotRouteHelpers";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/**
 * `GET /api/internal/admin/tilastot/yhteenveto/$tutkintoId` → tutkinnon koostetut
 * tilastot, valinnaisella `alku`/`loppu`-aikavälillä ja `profiiliId`-rajauksella.
 */
export const Route = createFileRoute("/api/internal/admin/tilastot/yhteenveto/$tutkintoId")({
  server: { handlers: { GET: (ctx) => loader(ctx) } },
});

async function loader({ params, request }: { params: { tutkintoId: string }; request: Request }) {
  const valmis = await valmisteleTilastoPyynto(params, request);
  if (!valmis.ok) {
    return new Response(valmis.response.body, {
      status: valmis.response.status,
      headers: NO_STORE,
    });
  }
  try {
    const result = await haeYhteenveto(valmis.tutkintoId, valmis.aikavali, valmis.profiiliId);
    return new Response(JSON.stringify(result), { status: 200, headers: NO_STORE });
  } catch (error) {
    const msg = (error as Error)?.message || "";
    logger.error("admin/tilastot/yhteenveto GET failed:", msg);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: NO_STORE,
    });
  }
}
