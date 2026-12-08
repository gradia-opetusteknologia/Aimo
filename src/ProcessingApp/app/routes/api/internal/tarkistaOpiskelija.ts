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

import type { ErrorResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { tarkistaOpiskelijaProfiili } from "../../../services/opiskelijaTarkistusService";

export const Route = createFileRoute("/api/internal/tarkistaOpiskelija")({
  server: { handlers: { POST: (ctx) => action(ctx) } },
});

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function action({ request }: { request: Request }) {
  try {
    const body: Record<string, unknown> = await request.json().catch(() => ({}));
    const rawProfile = body?.opiskelijaProfiili ?? body;

    const url = new URL(request.url);
    const tutkintoFromQuery =
      url.searchParams.get("tutkinto_id") || url.searchParams.get("tutkintoId");
    const tutkintoFromBody = body?.tutkinto_id;
    const tutkinto_id =
      (typeof tutkintoFromBody === "string" || typeof tutkintoFromBody === "number"
        ? String(tutkintoFromBody)
        : "") ||
      tutkintoFromQuery ||
      "";
    if (!tutkinto_id) {
      const errorResponse: ErrorResponse = {
        error: "Missing tutkinto_id (query ?tutkinto_id= or in JSON body)",
      };
      return jsonResponse(errorResponse, 400);
    }

    const tulos = await tarkistaOpiskelijaProfiili({ rawProfile, tutkintoId: tutkinto_id });

    if (tulos.tila === "virheellinen_syote") {
      return jsonResponse(tulos.virhe, 400);
    }

    return jsonResponse(tulos.profiili, 200);
  } catch (error) {
    logger.error("tarkistaOpiskelija.action failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = { error: "Internal server error" };
    return jsonResponse(errorResponse, 500);
  }
}
