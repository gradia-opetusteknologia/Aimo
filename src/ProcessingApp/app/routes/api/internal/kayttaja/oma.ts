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

import { KieliasetuksetRequest } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { getKayttajaProfiili, paivitaKieliasetukset } from "../../../../services/usersService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `GET /api/internal/kayttaja/oma` → kirjautuneen käyttäjän profiili: näytettävä
 * `EntraUpn` sekä tallennetut kieliasetukset (`uiKieli`, `kyselyKieli`).
 * Resolvoi samalla `aimo_users`-rivin.
 */
export const Route = createFileRoute("/api/internal/kayttaja/oma")({
  server: {
    handlers: {
      GET: (ctx) => loader(ctx),
      PUT: (ctx) => action(ctx),
    },
  },
});

async function loader({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  const profiili = await getKayttajaProfiili(user.aimoUserId, user.entraUpn);
  return json(profiili);
}

/**
 * `PUT /api/internal/kayttaja/oma` → päivittää käyttäjän kieliasetukset. Body
 * `{ uiKieli?, kyselyKieli? }` (vähintään toinen). Palauttaa päivitetyn profiilin.
 */
async function action({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  if (request.method !== "PUT") {
    return json({ error: "Method not allowed" }, 405);
  }

  const raw = await request.json().catch(() => null);
  const parsed = KieliasetuksetRequest.safeParse(raw);
  if (!parsed.success) {
    return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
  }

  try {
    await paivitaKieliasetukset(user.aimoUserId, parsed.data);
    const profiili = await getKayttajaProfiili(user.aimoUserId, user.entraUpn);
    return json(profiili);
  } catch (e) {
    logger.error("kayttaja/oma PUT failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
