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
 * Raportointirajapinnan (`/api/external/*`) API-avainvarmennus.
 * Avain luetaan otsakkeesta `Authorization: Bearer <key>` tai `X-API-Key: <key>`;
 * query-parametria ei tueta tietoturvasyistä.
 */

import { tarkistaApiAvain, tunnistaApiAvain } from "./apiAvaimetService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/** Poimii selväkielisen avaimen sallituista otsakkeista; `null` jos puuttuu. */
export function lueApiAvainOtsakkeesta(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth && auth.length >= 7 && auth.slice(0, 7).toLowerCase() === "bearer ") {
    return auth.slice(7).trim() || null;
  }
  const xApiKey = request.headers.get("x-api-key");
  return xApiKey?.trim() || null;
}

/**
 * Varmistaa voimassa olevan API-avaimen. Palauttaa `null` kun avain kelpaa, tai
 * valmiin 401-vastauksen kun avain puuttuu/on virheellinen. Onnistuessa
 * `viimeisin_kaytto_at` päivittyy.
 */
export async function vaadiApiAvain(request: Request): Promise<Response | null> {
  const avain = lueApiAvainOtsakkeesta(request);
  const kelpaa = await tarkistaApiAvain(avain);
  if (!kelpaa) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: NO_STORE,
    });
  }
  return null;
}

/** Onnistunut valtuutus palauttaa avaimen tunnisteen; muuten valmiin 401-vastauksen. */
export type ApiAvainValtuutus =
  | { ok: true; avain: { id: number; etuliite: string } }
  | { ok: false; response: Response };

/**
 * Kuten `vaadiApiAvain`, mutta palauttaa onnistuessa avaimen tunnisteen
 * (`id` + `etuliite`) audit-lokitusta varten. Ei koskaan palauta
 * selväkielistä avainta.
 */
export async function vaadiApiAvainTunniste(request: Request): Promise<ApiAvainValtuutus> {
  const avain = lueApiAvainOtsakkeesta(request);
  const tunnus = await tunnistaApiAvain(avain);
  if (!tunnus) {
    return {
      ok: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: NO_STORE,
      }),
    };
  }
  return { ok: true, avain: tunnus };
}
