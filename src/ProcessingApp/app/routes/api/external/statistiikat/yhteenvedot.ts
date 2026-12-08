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
import { haeKaikkiYhteenvedot } from "../../../../services/statisticsQueryService";
import { parseAikavali } from "../../../../services/tilastotParams";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

export const Route = createFileRoute("/api/external/statistiikat/yhteenvedot")({
  server: { handlers: { GET: (ctx) => loader(ctx) } },
});

async function loader({ request }: { request: Request }) {
  const valtuutus = await vaadiApiAvainTunniste(request);
  if (!valtuutus.ok) return valtuutus.response;
  // Audit: mikä API-avain haki tilastoja. Ei koskaan selväkielistä avainta.
  logger.info(
    `[stats-api-audit] type=read op=statistiikat/yhteenvedot method=GET ` +
      `actor=apikey#${valtuutus.avain.id}(${valtuutus.avain.etuliite})`,
  );
  try {
    const aikavali = parseAikavali(request);
    if (!aikavali.ok) {
      return new Response(JSON.stringify({ error: aikavali.error }), {
        status: 400,
        headers: NO_STORE,
      });
    }

    const result = await haeKaikkiYhteenvedot(aikavali.value);

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: NO_STORE,
    });
  } catch (error) {
    logger.error("yhteenvedot (external) loader failed:", (error as Error)?.message, error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: NO_STORE,
    });
  }
}
