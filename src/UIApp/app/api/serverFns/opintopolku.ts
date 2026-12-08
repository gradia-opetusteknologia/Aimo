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

import { OpintopolkuHaeRequest } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { processingAppFetch } from "~/api/fetchUtils";
import { entraHeaders } from "~/auth/serverAuth";
import { userFnMiddleware } from "~/auth/serverFnAuth";

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/** Jäsennä JSON-runko turvallisesti (virheellinen syöte -> undefined). */
function safeJsonParse(data: string | undefined): unknown {
  if (!data) return undefined;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

/**
 * Onko upstream-runko jäsennettävä `OpintopolkuVirheResponse` (sisältää
 * `virheluokka`-kentän)?
 */
function onJasennettavaVirhevastaus(text: string): boolean {
  if (!text) return false;
  try {
    const parsed: unknown = JSON.parse(text);
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as { virheluokka?: unknown }).virheluokka === "string"
    );
  } catch {
    return false;
  }
}

/**
 * Oma opintopolku -tuonti. Välittää selaimen rungon (`data`-merkkijono)
 * ProcessingAppin sisäiselle `/api/internal/opintopolku/hae` -rajapinnalle.
 */
export const opintopolkuHakuFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    // Validoi tuontipyynnön rakenne jo UIApp:n BFF-rajalla ennen ProcessingApp-kutsua.
    // `jakolinkkiUrl`:n sisältö/kaava validoidaan ProcessingApp:ssa.
    const parsed = OpintopolkuHaeRequest.safeParse(safeJsonParse(data));
    if (!parsed.success) {
      logger.warn("opintopolkuHakuFn: virheellinen runko", parsed.error.issues[0]?.path.join("."));
      return new Response(
        JSON.stringify({ error: "Virheellinen pyyntö", virheluokka: "validointi" }),
        { status: 400, headers: JSON_HEADERS },
      );
    }
    const request = getRequest();
    try {
      const res = await processingAppFetch(
        `/api/internal/opintopolku/hae`,
        {
          method: "POST",
          headers: { ...JSON_HEADERS, ...entraHeaders(request) },
          body: data || "{}",
        },
        30_000,
      );
      const text = await res.text();
      if (res.ok) {
        return new Response(text, { status: 200, headers: JSON_HEADERS });
      }
      if (res.status >= 500) {
        logger.error("opintopolkuHakuFn upstream failure:", res.status, text);
      } else {
        logger.warn("opintopolkuHakuFn upstream returned non-ok:", res.status, text);
      }
      if (onJasennettavaVirhevastaus(text)) {
        return new Response(text, { status: res.status, headers: JSON_HEADERS });
      }
      const virheluokka = res.status >= 500 ? "verkko" : "tuntematon";
      return new Response(JSON.stringify({ error: "Taustapalvelun virhe", virheluokka }), {
        status: res.status,
        headers: JSON_HEADERS,
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const isVerkkovirhe = isTimeout || err instanceof TypeError;
      const errorMessage = isTimeout
        ? "Request timed out. Please try again."
        : "Internal server error";
      logger.error("opintopolkuHakuFn failed:", (err as Error)?.message, { isTimeout });
      return new Response(
        JSON.stringify({
          error: errorMessage,
          virheluokka: isVerkkovirhe ? "verkko" : "tuntematon",
        }),
        { status: isTimeout ? 504 : isVerkkovirhe ? 502 : 500, headers: JSON_HEADERS },
      );
    }
  });
