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
import { vaadiApiAvainTunniste } from "../../../../services/apiAvainAuth";
import { valmisteleTilastoPyynto } from "../../../../services/tilastotRouteHelpers";
import { haeHaastattelut } from "../../../../services/tutkinnotQueryService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

export const Route = createFileRoute("/api/external/statistiikat/haastattelut/$tutkintoId")({
  server: { handlers: { GET: (ctx) => loader(ctx) } },
});

async function loader({ params, request }: { params: { tutkintoId: string }; request: Request }) {
  const valtuutus = await vaadiApiAvainTunniste(request);
  if (!valtuutus.ok) return valtuutus.response;
  // Audit: mikä API-avain haki tilastoja. Ei koskaan selväkielistä avainta.
  logger.info(
    `[stats-api-audit] type=read op=statistiikat/haastattelut method=GET ` +
      `tutkintoId=${params.tutkintoId} actor=apikey#${valtuutus.avain.id}(${valtuutus.avain.etuliite})`,
  );
  try {
    const valmis = await valmisteleTilastoPyynto(params, request);
    if (!valmis.ok) return valmis.response;

    const result = await haeHaastattelut(valmis.tutkintoId, valmis.aikavali, valmis.profiiliId);

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: NO_STORE,
    });
  } catch (error) {
    const msg = (error as Error)?.message || "";
    logger.error("tutkinnot (external) loader failed:", msg, error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: NO_STORE,
    });
  }
}
