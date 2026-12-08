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

import { Saavutettavuusseloste } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import {
  getSaavutettavuusseloste,
  upsertSaavutettavuusseloste,
} from "../../../../services/saavutettavuusselosteService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `PUT /api/internal/admin/saavutettavuusseloste` → tallentaa selosteen kaikki
 * kolme kieltä (body `{ fi, sv, en }`, jo sanitoitu UIApp:ssa). Resolvoi
 * muokkaajan Entra-otsakkeista vain audit-saraketta varten; varsinainen
 * pääkäyttäjävaltuutus tehdään UIApp:n `isAdmin`-portilla. Palauttaa
 * tallennetun sisällön.
 */
export const Route = createFileRoute("/api/internal/admin/saavutettavuusseloste")({
  server: { handlers: { PUT: (ctx) => action(ctx) } },
});

async function action({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const raw = await request.json().catch(() => null);
  const parsed = Saavutettavuusseloste.safeParse(raw);
  if (!parsed.success) {
    return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
  }

  try {
    await upsertSaavutettavuusseloste(parsed.data, {
      aimoUserId: user.aimoUserId,
      entraUpn: user.entraUpn,
    });
    const data = await getSaavutettavuusseloste();
    return json(data);
  } catch (e) {
    logger.error("admin/saavutettavuusseloste PUT failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
