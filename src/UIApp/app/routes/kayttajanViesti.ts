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

import type { VastaaKysymykseenRequest, VastaaKysymykseenResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import type { LoaderFunctionArgs } from "react-router";
import type { z } from "zod";
import { processingAppFetch } from "~/api/fetchUtils";
import { GetThreadId } from "~/auth/authUtils";

export async function action({ request }: LoaderFunctionArgs) {
  const threadId = GetThreadId(request);
  const body = await request.json().catch(() => ({}) as any);
  if (threadId === null || body.viesti === undefined) {
    logger.warn("kayttajanViesti.action: invalid request", {
      hasThreadId: threadId !== null,
      hasMessage: body.viesti !== undefined,
    });
    return new Response(JSON.stringify({ error: "Invalid request" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  try {
    const requestBody: z.input<typeof VastaaKysymykseenRequest> = body;
    const res = await processingAppFetch(
      "/api/internal/kayttajanViesti",
      {
        method: "POST",
        body: JSON.stringify(requestBody),
        headers: {
          "Content-Type": "application/json",
          "x-thread-id": threadId,
        },
      },
      30_000,
    );
    if (!res.ok) {
      const status = res.status;
      const text = await res.text().catch(() => res.statusText);
      if (status >= 500) {
        logger.error("kayttajanViesti.action upstream failure:", status, text);
      } else {
        logger.warn("kayttajanViesti.action upstream returned non-ok:", status, text);
      }
      return new Response(JSON.stringify({ error: "Unexpected error" }), {
        status: status >= 500 ? 502 : 400,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    const data: VastaaKysymykseenResponse = await res.json();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (err: any) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    const errorMessage = isTimeout
      ? "Request timed out. Please try again."
      : "Unexpected error";
    logger.error("kayttajanViesti.action failed:", err?.message, { isTimeout });
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: isTimeout ? 504 : 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
}
