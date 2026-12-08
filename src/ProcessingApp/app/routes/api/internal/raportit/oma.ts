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

import { LuoRaporttiRequest } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { getRaportti, luoRaportti, poistaRaportti } from "../../../../services/raportitService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/** `GET /api/internal/raportit/oma` → raportin metadata + raportti_data tai 204. */
export const Route = createFileRoute("/api/internal/raportit/oma")({
  server: {
    handlers: {
      GET: (ctx) => loader(ctx),
      POST: (ctx) => action(ctx),
      DELETE: (ctx) => action(ctx),
    },
  },
});

async function loader({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const raportti = await getRaportti(user.aimoUserId);
  if (!raportti) {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  return json(raportti);
}

/** `POST` → luo raportti; `DELETE` → poista raportti (GDPR). */
async function action({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  if (request.method === "DELETE") {
    await poistaRaportti(user.aimoUserId);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  if (request.method === "POST") {
    const raw = await request.json().catch(() => null);
    const parsed = LuoRaporttiRequest.safeParse(raw);
    if (!parsed.success) {
      return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
    }
    try {
      const meta = await luoRaportti(user.aimoUserId, parsed.data);
      return json(meta, 201);
    } catch (e) {
      logger.error("raportit/oma POST failed:", (e as Error)?.message);
      return json({ error: "Internal server error" }, 500);
    }
  }

  return json({ error: "Method not allowed" }, 405);
}
