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
 * Aimo is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with Aimo. If not, see
 * <https://www.gnu.org/licenses/>.
 */

import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { tarkistaTutkinnonPaivitykset } from "../../../../services/tutkintoKonfiguraatioService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `GET /api/internal/admin/tutkinnot/$id/paivitykset` → vertaa Aimon paikallista
 * OPH-lähdeleimaa rajapinnan tämänhetkiseen leimaan. Tässä `$id` on tutkinnon
 * (perusteen) id: peruste ja TOTSU ovat tutkinnon tasolla. Ei päivitä dataa.
 */
export const Route = createFileRoute("/api/internal/admin/tutkinnot/$id/paivitykset")({
  server: {
    handlers: {
      GET: (ctx) => getHandler(ctx),
    },
  },
});

async function getHandler({ request, params }: { request: Request; params: { id?: string } }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const tutkintoId = (params.id ?? "").trim();
  if (!/^\d+$/.test(tutkintoId)) return json({ error: "Virheellinen tutkinto-id" }, 400);
  try {
    const tarkistus = await tarkistaTutkinnonPaivitykset(tutkintoId);
    if (!tarkistus) return json({ error: "Tutkintoa ei löytynyt" }, 404);
    return json(tarkistus);
  } catch (e) {
    logger.error("admin/tutkinnot/$id/paivitykset GET failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
