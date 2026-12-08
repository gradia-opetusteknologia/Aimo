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
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { paivitaTutkinto } from "../../../../services/tutkintoKonfiguraatioService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `POST /api/internal/admin/tutkinnot/$id/refresh?kind=peruste|totsu` → hae
 * valitun lähteen (ePerusteet-peruste tai ePerusteet-AMOSAA/TOTSU) data
 * uudelleen tutkinnon tasolle. Tässä `$id` on tutkinnon (perusteen) id, ei
 * profiili-id: peruste ja TOTSU ovat tutkinnon tasolla ja jaettu kaikille
 * profiileille. Päivitys reconciloi kaikkien profiilien valinnat. Virheessä
 * data jätetään ennalleen ja `hakuStatus` asetetaan `error`-tilaan.
 */
export const Route = createFileRoute("/api/internal/admin/tutkinnot/$id/refresh")({
  server: {
    handlers: {
      POST: (ctx) => postHandler(ctx),
    },
  },
});

async function postHandler({ request, params }: { request: Request; params: { id?: string } }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const tutkintoId = (params.id ?? "").trim();
  if (!/^\d+$/.test(tutkintoId)) return json({ error: "Virheellinen tutkinto-id" }, 400);
  const kind = new URL(request.url).searchParams.get("kind") === "totsu" ? "totsu" : "peruste";
  try {
    const ok = await paivitaTutkinto(tutkintoId, kind, user);
    if (!ok) return json({ error: "Tutkintoa ei löytynyt" }, 404);
    return json({ ok: true });
  } catch (e) {
    logger.error("admin/tutkinnot/$id/refresh POST failed:", (e as Error)?.message);
    return json({ error: "Päivitys epäonnistui", detail: (e as Error)?.message }, 502);
  }
}
