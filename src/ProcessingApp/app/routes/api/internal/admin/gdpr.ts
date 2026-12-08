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
import { haeTietopyynto } from "../../../../services/tietopyyntoService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `POST /api/internal/admin/gdpr` → kokoaa GDPR-tietopyynnön käyttäjän
 * tunnisteella. Body: `{ tunniste }`
 * (EntraOid tai EntraUpn). Pääkäyttäjävaltuutus tehdään UIApp:n
 * `adminFnMiddleware`-portilla; tämä reitti palvelee vain palveluiden välisen
 * `x-internal-auth`-tarkistuksen läpäisevät pyynnöt (ks. `app/server.ts`).
 * Kohdekäyttäjä luetaan rungosta — ei pyynnön omistajan otsakkeista.
 */
export const Route = createFileRoute("/api/internal/admin/gdpr")({
  server: { handlers: { POST: (ctx) => action(ctx) } },
});

async function action({ request }: { request: Request }) {
  try {
    const body = (await request.json().catch(() => null)) as { tunniste?: unknown } | null;
    const tunniste = typeof body?.tunniste === "string" ? body.tunniste.trim() : "";
    if (!tunniste) {
      return json({ error: "Missing tunniste" }, 400);
    }
    const vastaus = await haeTietopyynto(tunniste);
    return json(vastaus, 200);
  } catch (e) {
    logger.error("admin/gdpr POST failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
