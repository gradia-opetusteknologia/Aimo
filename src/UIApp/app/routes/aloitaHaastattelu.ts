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

import { type AloitaHaastatteluRequest, type AloitaHaastatteluResponse, Kieli } from "@ostu/models";
import { logger } from "@ostu/utils";
import type { LoaderFunctionArgs } from "react-router";
import type { z } from "zod";
import { processingAppFetch } from "~/api/fetchUtils";
import { getLocale } from "~/middleware/i18next";

export async function action({ request, context }: LoaderFunctionArgs) {
  const headerLocale = request.headers.get("x-ostu-locale");
  let locale = getLocale(context) as "fi" | "sv" | "en";
  const parsed = Kieli.safeParse(headerLocale);
  if (parsed.success) {
    locale = parsed.data as "fi" | "sv" | "en";
  }
  const body = await request.json().catch(() => ({}) as any);
  const tutkintoIdParam = body?.tutkinto_id ? String(body.tutkinto_id) : null;
  if (!tutkintoIdParam) {
    logger.warn("aloitaHaastattelu.action: missing tutkinto_id");
    return new Response(JSON.stringify({ error: "Missing tutkinto_id" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  const requestBody: z.input<typeof AloitaHaastatteluRequest> = {
    kieli: locale,
    tutkinto_id: tutkintoIdParam,
    opiskelijaProfiili: body?.opiskelijaProfiili,
  };
  let res: Response;
  try {
    res = await processingAppFetch(
      "/api/internal/aloitaHaastattelu",
      {
        method: "POST",
        body: JSON.stringify(requestBody),
        headers: {
          "Content-Type": "application/json",
        },
      },
      45000,
    );
  } catch (err: any) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    const errorMessage = isTimeout
      ? "Request timed out. Please try again."
      : "Unexpected error";
    logger.error("aloitaHaastattelu.action failed:", err?.message, {
      tutkintoId: tutkintoIdParam,
      isTimeout,
    });
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: isTimeout ? 504 : 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  if (!res.ok) {
    const status = res.status;
    const text = await res.text().catch(() => res.statusText);
    if (status >= 500) {
      logger.error("aloitaHaastattelu.action upstream failure:", status, text);
    } else {
      logger.warn("aloitaHaastattelu.action upstream returned non-ok:", status, text);
    }
    return new Response(JSON.stringify({ error: "Unexpected error" }), {
      status: status >= 500 ? 502 : 400,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  const data: AloitaHaastatteluResponse = await res.json();
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
