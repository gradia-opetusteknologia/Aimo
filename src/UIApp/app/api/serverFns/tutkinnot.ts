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

import type { TutkinnotResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createServerFn } from "@tanstack/react-start";
import { processingAppFetch } from "~/api/fetchUtils";
import { userFnMiddleware } from "~/auth/serverFnAuth";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/**
 * Hae tutkinnot kirjautuneelle käyttäjälle. Vastaus on kielriippumaton: nimet ja
 * tutkintonimikkeet tulevat `LocalizedString`-muodossa (kaikki kielet kerralla),
 * ja UI-kieli resolvoidaan vasta renderöinnissä — siksi pyyntö ei välitä kieltä.
 * Palauttaa raa'an `Response`:n, joten kutsukohta voi käyttää tuttua
 * `res.ok`/`res.json()`.
 */
export const getTutkinnotFn = createServerFn({ method: "GET" })
  .middleware([userFnMiddleware])
  .handler(async () => {
    try {
      const res = await processingAppFetch("/api/internal/tutkinnot", {}, 15000);
      if (res.ok) {
        const data: TutkinnotResponse = await res.json();
        return new Response(JSON.stringify(data), { status: 200, headers: NO_STORE });
      }
      const status = res.status;
      const text = await res.text().catch(() => res.statusText);
      if (status >= 500) {
        logger.error("getTutkinnotFn upstream failure:", status, text);
      } else {
        logger.warn("getTutkinnotFn upstream returned non-ok:", status, text);
      }
      throw Error("Datan haku epäonnistui");
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const errorMessage = isTimeout ? "Request timed out. Please try again." : "Unexpected error";
      logger.error("getTutkinnotFn failed:", (err as Error)?.message, { isTimeout });
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: isTimeout ? 504 : 500,
        headers: NO_STORE,
      });
    }
  });
