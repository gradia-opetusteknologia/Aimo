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

import type { ApiAvainLuontiPyynto } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { listaaApiAvaimet, luoApiAvain } from "../../../../services/apiAvaimetService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `GET /api/internal/admin/api-avaimet` → listaa avaimet metatietoineen.
 * `POST /api/internal/admin/api-avaimet` → luo uusi avain; palauttaa
 * selväkielisen avaimen kertaalleen. Sisäverkkokutsu; pääkäyttäjävaltuutus
 * tehdään UIApp:n `isAdmin`-portilla, käyttäjä resolvoidaan vain audit-saraketta
 * varten.
 */
export const Route = createFileRoute("/api/internal/admin/api-avaimet")({
  server: { handlers: { GET: (ctx) => list(ctx), POST: (ctx) => create(ctx) } },
});

async function list({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  try {
    return json(await listaaApiAvaimet());
  } catch (e) {
    logger.error("admin/api-avaimet GET failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}

async function create({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const raw = (await request.json().catch(() => null)) as ApiAvainLuontiPyynto | null;
  const kuvaus = typeof raw?.kuvaus === "string" ? raw.kuvaus : null;

  try {
    const luotu = await luoApiAvain({
      kuvaus,
      tekija: { aimoUserId: user.aimoUserId, entraUpn: user.entraUpn },
    });
    return json(luotu, 201);
  } catch (e) {
    logger.error("admin/api-avaimet POST failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
