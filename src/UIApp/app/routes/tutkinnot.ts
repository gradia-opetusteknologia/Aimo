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

import { Kieli, type TutkinnotResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import type { LoaderFunctionArgs } from "react-router";
import { processingAppFetch } from "~/api/fetchUtils";
import { getLocale } from "~/middleware/i18next";

export async function loader({ context, request }: LoaderFunctionArgs) {
  const headerLocale = request.headers.get("x-ostu-locale");
  let locale = getLocale(context);
  const parsed = Kieli.safeParse(headerLocale);
  if (parsed.success) {
    locale = parsed.data;
  }
  try {
    const res = await processingAppFetch(`/api/internal/tutkinnot/${locale}`, {}, 15000);
    if (res.ok) {
      const data: TutkinnotResponse = await res.json();
      const headers = new Headers({ "Content-Type": "application/json" });
      headers.set("Cache-Control", "no-store");
      return new Response(JSON.stringify(data), { status: 200, headers });
    } else {
      const status = res.status;
      const text = await res.text().catch(() => res.statusText);
      if (status >= 500) {
        logger.error("tutkinnot.loader upstream failure:", status, text);
      } else {
        logger.warn("tutkinnot.loader upstream returned non-ok:", status, text);
      }
      throw Error("Datan haku epäonnistui");
    }
  } catch (err: any) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    const errorMessage = isTimeout
      ? "Request timed out. Please try again."
      : "Unexpected error";
    logger.error("tutkinnot.loader failed:", err?.message, { locale, isTimeout });
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: isTimeout ? 504 : 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
}
