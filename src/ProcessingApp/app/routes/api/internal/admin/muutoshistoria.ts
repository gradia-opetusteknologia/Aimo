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

import { MuutoshistoriaParams } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { haeKonfiguraatioMuutokset } from "../../../../services/konfiguraatioMuutosService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/**
 * `GET /api/internal/admin/muutoshistoria` → konfiguraatiomuutosten yhtenäinen
 * loki uusin ensin. Query: `kohdealue?`, `alku?`, `loppu?`
 * (ISO `YYYY-MM-DD`), `limit?`, `offset?`. Sisäverkkokutsu; pääkäyttäjävaltuutus
 * tehdään UIApp:n `isAdmin`-portilla.
 */
export const Route = createFileRoute("/api/internal/admin/muutoshistoria")({
  server: { handlers: { GET: ({ request }) => loader(request) } },
});

/** Jäsentää numeroparametrin URL:sta tai palauttaa `undefined`. */
function numParam(raw: string | null): number | undefined {
  if (raw == null || raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : Number.NaN;
}

async function loader(request: Request) {
  try {
    const url = new URL(request.url);
    const parsed = MuutoshistoriaParams.safeParse({
      kohdealue: url.searchParams.get("kohdealue") ?? undefined,
      alku: url.searchParams.get("alku") ?? undefined,
      loppu: url.searchParams.get("loppu") ?? undefined,
      limit: numParam(url.searchParams.get("limit")),
      offset: numParam(url.searchParams.get("offset")),
    });
    if (!parsed.success) {
      return new Response(JSON.stringify({ error: "Invalid request" }), {
        status: 400,
        headers: NO_STORE,
      });
    }

    const result = await haeKonfiguraatioMuutokset(parsed.data);
    return new Response(JSON.stringify(result), { status: 200, headers: NO_STORE });
  } catch (e) {
    logger.error("admin/muutoshistoria GET failed:", (e as Error)?.message);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: NO_STORE,
    });
  }
}
