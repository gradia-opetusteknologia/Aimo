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
import { haeTotsuKatalogi } from "../../../../services/eperusteetHakuService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `GET /api/internal/admin/tutkinnot/totsut` → TOTSU-haku (eperusteet-amosaa
 * opetussuunnitelmat) wizardin sivulle 2. Vaatii `perusteId`-
 * parametrin, jonka mukaiset opetussuunnitelmat haetaan.
 */
export const Route = createFileRoute("/api/internal/admin/tutkinnot/totsut")({
  server: {
    handlers: {
      GET: (ctx) => getHandler(ctx),
    },
  },
});

async function getHandler({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const url = new URL(request.url);
  const perusteId = (url.searchParams.get("perusteId") ?? "").trim();
  if (!perusteId) return json({ error: "Puuttuva perusteId" }, 400);
  const nimi = url.searchParams.get("nimi") ?? undefined;
  const sivu = numParam(url.searchParams.get("sivu"));
  const sivukoko = numParam(url.searchParams.get("sivukoko"));

  try {
    const result = await haeTotsuKatalogi({ perusteId, nimi, sivu, sivukoko });
    return json(result);
  } catch (e) {
    logger.error("admin/tutkinnot/totsut GET failed:", (e as Error)?.message);
    return json({ error: "TOTSU-haku epäonnistui", detail: (e as Error)?.message }, 502);
  }
}

function numParam(v: string | null): number | undefined {
  if (v == null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
