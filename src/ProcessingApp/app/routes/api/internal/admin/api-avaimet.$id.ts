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
import { kumoaApiAvain } from "../../../../services/apiAvaimetService";
import { parsePositiveIntParam } from "../../../../services/tilastotParams";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `DELETE /api/internal/admin/api-avaimet/$id` → kumoaa avaimen pehmeästi.
 * Sisäverkkokutsu; pääkäyttäjävaltuutus tehdään UIApp:n `isAdmin`-portilla.
 */
export const Route = createFileRoute("/api/internal/admin/api-avaimet/$id")({
  server: { handlers: { DELETE: (ctx) => action(ctx) } },
});

async function action({ params, request }: { params: { id: string }; request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const id = parsePositiveIntParam(params.id);
  if (id === null) return json({ error: "Invalid id" }, 400);

  try {
    const kumottu = await kumoaApiAvain(id, {
      aimoUserId: user.aimoUserId,
      entraUpn: user.entraUpn,
    });
    if (!kumottu) return json({ error: "Not found" }, 404);
    return json({ ok: true });
  } catch (e) {
    logger.error("admin/api-avaimet DELETE failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
