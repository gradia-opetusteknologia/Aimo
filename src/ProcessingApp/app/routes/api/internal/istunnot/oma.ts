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

import { IstunnonTilaUpsertRequest } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { deleteIstunto, getIstunto, upsertIstunto } from "../../../../services/istunnotService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/** `GET /api/internal/istunnot/oma` → käyttäjän keskeneräinen istunto tai 204. */
export const Route = createFileRoute("/api/internal/istunnot/oma")({
  server: {
    handlers: {
      GET: (ctx) => loader(ctx),
      PUT: (ctx) => action(ctx),
      DELETE: (ctx) => action(ctx),
    },
  },
});

async function loader({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const istunto = await getIstunto(user.aimoUserId);
  if (!istunto) {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  return json(istunto);
}

/**
 * `PUT` → upsert istunto (optimistinen lukko); `DELETE` → poista istunto.
 */
async function action({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  if (request.method === "DELETE") {
    await deleteIstunto(user.aimoUserId);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  if (request.method === "PUT") {
    const raw = await request.json().catch(() => null);
    const parsed = IstunnonTilaUpsertRequest.safeParse(raw);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path.join(".");
      logger.warn("istunnot/oma PUT validointi epäonnistui:", `field=${field ?? "-"}`);
      return json({ error: "Invalid request", field }, 400);
    }
    try {
      const result = await upsertIstunto(user.aimoUserId, parsed.data);
      if (!result.ok) return json({ error: result.error, koodi: result.koodi }, result.status);
      return json(result.istunto);
    } catch (e) {
      logger.error("istunnot/oma PUT failed:", (e as Error)?.message);
      return json({ error: "Internal server error" }, 500);
    }
  }

  return json({ error: "Method not allowed" }, 405);
}
