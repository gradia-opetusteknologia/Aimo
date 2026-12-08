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
import { laskeProfiilinKaytto } from "../../../../services/tutkintoKonfiguraatioService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `GET /api/internal/admin/tutkinnot/$id/kaytto` → kuinka monta keskeneräistä
 * kyselyä (`istunnon_tila`) viittaa profiiliin (profiili-id polussa). Käytetään
 * profiilin poiston varoituksessa; valmiita raportteja ei lasketa,
 * koska poisto ei vaikuta niihin.
 */
export const Route = createFileRoute("/api/internal/admin/tutkinnot/$id/kaytto")({
  server: {
    handlers: {
      GET: (ctx) => getHandler(ctx),
    },
  },
});

async function getHandler({ request, params }: { request: Request; params: { id?: string } }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const id = (params.id ?? "").trim();
  if (!/^\d+$/.test(id)) return json({ error: "Virheellinen profiili-id" }, 400);
  try {
    const kaytto = await laskeProfiilinKaytto(Number(id));
    return json(kaytto);
  } catch (e) {
    logger.error("admin/tutkinnot/$id/kaytto GET failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
