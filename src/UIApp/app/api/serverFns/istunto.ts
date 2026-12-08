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

import { IstunnonTilaUpsertRequest } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { processingAppFetch } from "~/api/fetchUtils";
import { entraHeaders } from "~/auth/serverAuth";
import { userFnMiddleware } from "~/auth/serverFnAuth";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/** Jäsennä JSON-runko turvallisesti (virheellinen syöte -> null). */
function safeJsonParse(data: string | undefined): unknown {
  if (!data) return undefined;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

/**
 * Hae kirjautuneen käyttäjän keskeneräinen istunto. Välittää Entra-otsakkeet
 * ProcessingAppille omistajan resolvointia varten.
 */
export const getIstuntoFn = createServerFn({ method: "GET" })
  .middleware([userFnMiddleware])
  .handler(async () => {
    const headers = entraHeaders(getRequest());
    try {
      const res = await processingAppFetch("/api/internal/istunnot/oma", {
        method: "GET",
        headers,
      });
      if (res.status === 204) {
        return new Response(JSON.stringify(null), { status: 200, headers: NO_STORE });
      }
      const text = await res.text();
      return new Response(text || "null", { status: res.ok ? 200 : res.status, headers: NO_STORE });
    } catch (e) {
      logger.error("getIstuntoFn failed:", (e as Error)?.message);
      return new Response(JSON.stringify({ error: "Unexpected error" }), {
        status: 502,
        headers: NO_STORE,
      });
    }
  });

/**
 * Tallenna (PUT) kirjautuneen käyttäjän keskeneräinen istunto. Runko välitetään
 * sellaisenaan (JSON-merkkijono) ProcessingAppille.
 */
export const saveIstuntoFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .validator((body: string) => body)
  .handler(async ({ data }) => {
    // Validoi runko jo UIApp:n BFF-rajalla ennen kuin se välitetään ProcessingApp:lle.
    const parsed = IstunnonTilaUpsertRequest.safeParse(safeJsonParse(data));
    if (!parsed.success) {
      logger.warn("saveIstuntoFn: virheellinen runko", parsed.error.issues[0]?.path.join("."));
      return new Response(
        JSON.stringify({
          error: "Invalid request data",
          field: parsed.error.issues[0]?.path.join("."),
        }),
        { status: 400, headers: NO_STORE },
      );
    }
    const headers = entraHeaders(getRequest());
    try {
      const res = await processingAppFetch("/api/internal/istunnot/oma", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...headers },
        body: data,
      });
      const text = await res.text();
      return new Response(text || "{}", { status: res.status, headers: NO_STORE });
    } catch (e) {
      logger.error("saveIstuntoFn failed:", (e as Error)?.message);
      return new Response(JSON.stringify({ error: "Unexpected error" }), {
        status: 502,
        headers: NO_STORE,
      });
    }
  });

/** Poista (DELETE) kirjautuneen käyttäjän keskeneräinen istunto. */
export const deleteIstuntoFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .handler(async () => {
    const headers = entraHeaders(getRequest());
    try {
      const res = await processingAppFetch("/api/internal/istunnot/oma", {
        method: "DELETE",
        headers,
      });
      return new Response(null, {
        status: res.status === 204 ? 204 : res.status,
        headers: NO_STORE,
      });
    } catch (e) {
      logger.error("deleteIstuntoFn failed:", (e as Error)?.message);
      return new Response(JSON.stringify({ error: "Unexpected error" }), {
        status: 502,
        headers: NO_STORE,
      });
    }
  });
