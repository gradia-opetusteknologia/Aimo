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

import { ProfiiliSave } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import {
  haeProfiiliDetail,
  kloonaaProfiili,
  poistaProfiili,
  tallennaProfiili,
} from "../../../../services/tutkintoKonfiguraatioService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/** Jäsennä profiilin numeerinen tunniste polusta. `null` jos virheellinen. */
function parseProfiiliId(raw: string | undefined): number | null {
  const id = (raw ?? "").trim();
  if (!/^\d+$/.test(id)) return null;
  const n = Number(id);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * `GET/PUT/DELETE/POST /api/internal/admin/tutkinnot/$id` → yhden profiilin
 * (profiili-id polussa) luku, tallennus, pehmeä poisto ja kloonaus.
 * - `GET` lataa profiilin täydet tiedot muokkausta varten.
 * - `PUT` tallentaa profiilin (peruste lukittu — `$id` määrää profiilin).
 * - `DELETE` poistaa profiilin pehmeästi.
 * - `POST` kloonaa profiilin uudeksi profiiliksi saman tutkinnon alle.
 */
export const Route = createFileRoute("/api/internal/admin/tutkinnot/$id")({
  server: {
    handlers: {
      GET: (ctx) => getHandler(ctx),
      PUT: (ctx) => putHandler(ctx),
      DELETE: (ctx) => deleteHandler(ctx),
      POST: (ctx) => postHandler(ctx),
    },
  },
});

async function getHandler({ request, params }: { request: Request; params: { id?: string } }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const profiiliId = parseProfiiliId(params.id);
  if (profiiliId == null) return json({ error: "Virheellinen profiili-id" }, 400);
  try {
    const detail = await haeProfiiliDetail(profiiliId);
    if (!detail) return json({ error: "Profiilia ei löytynyt" }, 404);
    return json(detail);
  } catch (e) {
    logger.error("admin/tutkinnot/$id GET failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}

async function putHandler({ request, params }: { request: Request; params: { id?: string } }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const profiiliId = parseProfiiliId(params.id);
  if (profiiliId == null) return json({ error: "Virheellinen profiili-id" }, 400);

  const raw = await request.json().catch(() => null);
  // Pakota profiiliId polusta: muokkauksessa profiili on lukittu.
  const parsed = ProfiiliSave.safeParse({ ...(raw as object), profiiliId });
  if (!parsed.success) {
    return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
  }

  try {
    const detail = await tallennaProfiili(parsed.data, user);
    return json(detail);
  } catch (e) {
    logger.error("admin/tutkinnot/$id PUT failed:", (e as Error)?.message);
    return json({ error: "Tallennus epäonnistui", detail: (e as Error)?.message }, 502);
  }
}

async function deleteHandler({ request, params }: { request: Request; params: { id?: string } }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const profiiliId = parseProfiiliId(params.id);
  if (profiiliId == null) return json({ error: "Virheellinen profiili-id" }, 400);
  try {
    const ok = await poistaProfiili(profiiliId, user);
    if (!ok) return json({ error: "Profiilia ei löytynyt" }, 404);
    return json({ ok: true });
  } catch (e) {
    logger.error("admin/tutkinnot/$id DELETE failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}

async function postHandler({ request, params }: { request: Request; params: { id?: string } }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const profiiliId = parseProfiiliId(params.id);
  if (profiiliId == null) return json({ error: "Virheellinen profiili-id" }, 400);
  try {
    const detail = await kloonaaProfiili(profiiliId, user);
    if (!detail) return json({ error: "Profiilia ei löytynyt" }, 404);
    return json(detail, 201);
  } catch (e) {
    logger.error("admin/tutkinnot/$id POST (kloonaus) failed:", (e as Error)?.message);
    return json({ error: "Kloonaus epäonnistui", detail: (e as Error)?.message }, 502);
  }
}
