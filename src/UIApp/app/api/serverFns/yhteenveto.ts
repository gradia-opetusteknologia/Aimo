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
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { processingAppFetch } from "~/api/fetchUtils";
import { entraHeaders } from "~/auth/serverAuth";
import { userFnMiddleware } from "~/auth/serverFnAuth";

/**
 * Tarkista opiskelijan tiedot yhteenvetonäkymää varten. Välittää selaimen rungon
 * (`data`-merkkijono) ProcessingAppin `/api/internal/tarkistaOpiskelija`:lle.
 */
export const tarkistaOpiskelijaFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    const request = getRequest();
    try {
      const res = await processingAppFetch(
        `/api/internal/tarkistaOpiskelija`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...entraHeaders(request) },
          body: data || "{}",
        },
        // Oltava suurempi kuin ProcessingAppin oma rikastusbudjetti
        // (`RIKASTUKSEN_AIKABUDJETTI_MS`, 42 s). Aiemmin tämä oli 30 s eli
        // tiukempi kuin taustapalvelun kutsu, jolloin hidas mallikutsu katkesi
        // täällä ja opiskelija jäi virheruutuun sen sijaan että olisi saanut
        // yhteenvedon oletusmerkinnöillä.
        60_000,
      );
      if (!res.ok) {
        const status = res.status;
        const text = await res.text().catch(() => res.statusText);
        if (status >= 500) {
          logger.error("tarkistaOpiskelijaFn upstream failure:", status, text);
        } else {
          logger.warn("tarkistaOpiskelijaFn upstream returned non-ok:", status, text);
        }
        return new Response(text || '{"error":"Taustapalvelun virhe"}', {
          status: res.status,
          headers: { "Content-Type": "application/json" },
        });
      }
      const responseData = await res.text();
      return new Response(responseData, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const errorMessage = isTimeout
        ? "Request timed out. Please try again."
        : (err as Error)?.message || "Internal server error";
      logger.error("tarkistaOpiskelijaFn failed:", (err as Error)?.message, { isTimeout });
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: isTimeout ? 504 : 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  });
