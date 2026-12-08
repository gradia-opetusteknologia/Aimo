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

/**
 * Julkisen raportointirajapinnan (`/api/raportointi/*`) BFF-proxy.
 *
 * Tämä polku on lisätty Easy Authin `excludedPaths`-listalle, joten se ohittaa
 * Entra-kirjautumisen. Varsinainen pääsynvalvonta on API-avain, joka välitetään
 * sellaisenaan ProcessingAppin sisäiselle `/api/external/*`-reitille (joka tekee
 * avainvarmennuksen). UIApp lisää `x-internal-auth`-otsakkeen automaattisesti.
 *
 * Upstream-vastaus palautetaan sellaisenaan, myös avaimen puuttuessa 401
 * (`{ "error": "Unauthorized" }`) selaimelle. Kirjautumisohjausta ei tehdä:
 * kirjautuminen ei voi tuoda avainotsaketta mukaan, joten se johtaisi loputtomaan
 * login-silmukkaan.
 */

import { logger } from "@ostu/utils";
import { processingAppFetch } from "~/api/fetchUtils";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;
const TIMEOUT_MS = 15_000;

/** Poimii sallitut avainotsakkeet eteenpäin välitettäväksi. */
function avainOtsakkeet(request: Request): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const auth = request.headers.get("authorization");
  if (auth) headers.authorization = auth;
  const xApiKey = request.headers.get("x-api-key");
  if (xApiKey) headers["x-api-key"] = xApiKey;
  return headers;
}

/**
 * Välittää GET-pyynnön ProcessingAppin ulkoiselle reitille ja muotoilee vastauksen.
 * @param upstreamPath ProcessingAppin polku ilman query-osaa, esim. `/api/external/statistiikat/tutkinnot`.
 */
export async function proxyRaportointi(request: Request, upstreamPath: string): Promise<Response> {
  const search = new URL(request.url).search;
  let res: Response;
  try {
    res = await processingAppFetch(
      `${upstreamPath}${search}`,
      { method: "GET", headers: avainOtsakkeet(request) },
      TIMEOUT_MS,
    );
  } catch (e) {
    logger.error("raportointi-proxy: upstream-kutsu epäonnistui:", (e as Error)?.message);
    return new Response(JSON.stringify({ error: "Service unavailable" }), {
      status: 502,
      headers: NO_STORE,
    });
  }

  const body = await res.text();
  return new Response(body, {
    status: res.status,
    headers: {
      "Content-Type": res.headers.get("content-type") || "application/json",
      "Cache-Control": "no-store",
    },
  });
}
