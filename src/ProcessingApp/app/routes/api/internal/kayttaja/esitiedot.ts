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

import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { haeEsitiedot } from "../../../../services/kayttajanEsitiedotService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/**
 * `GET /api/internal/kayttaja/esitiedot` → käyttäjän muistetut esitiedot, joilla
 * uusi kysely esitäytetään, tai 204 jos niitä ei ole.
 *
 * Kirjoituspuolta ei ole: esitiedot päivittyvät istunnon tallennuksen
 * sivuvaikutuksena (`upsertIstunto`, `aloitaHaastatteluIstunto`). Poistorajapintaa
 * ei myöskään ole — tallennusta ei voi ottaa pois käytöstä eikä tietoja tyhjentää
 * itse, vaan ne poistuvat retention mukana.
 */
export const Route = createFileRoute("/api/internal/kayttaja/esitiedot")({
  server: {
    handlers: {
      GET: (ctx) => loader(ctx),
    },
  },
});

async function loader({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const esitiedot = await haeEsitiedot(user.aimoUserId);
  if (!esitiedot) {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  return new Response(JSON.stringify(esitiedot), { status: 200, headers: NO_STORE });
}
