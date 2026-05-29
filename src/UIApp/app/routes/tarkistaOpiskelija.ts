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
import type { LoaderFunctionArgs } from "react-router";
import { processingAppFetch } from "~/api/fetchUtils";

export async function action({ request }: LoaderFunctionArgs) {
  const body = await request.json().catch(() => ({}) as any);
  try {
    const res = await processingAppFetch(
      `/api/internal/tarkistaOpiskelija`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      30_000,
    );
    if (!res.ok) {
      const status = res.status;
      const text = await res.text().catch(() => res.statusText);
      if (status >= 500) {
        logger.error("tarkistaOpiskelija.action upstream failure:", status, text);
      } else {
        logger.warn("tarkistaOpiskelija.action upstream returned non-ok:", status, text);
      }
      return new Response(text || '{"error":"Taustapalvelun virhe"}', {
        status: res.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    const data = await res.text();
    return new Response(data, { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (err: any) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    const errorMessage = isTimeout
      ? "Request timed out. Please try again."
      : err?.message || "Internal server error";
    logger.error("tarkistaOpiskelija.action failed:", err?.message, { isTimeout });
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: isTimeout ? 504 : 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
