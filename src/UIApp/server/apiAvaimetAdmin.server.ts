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
 * Raportointirajapinnan API-avainten hallinnan palvelinpuoli (BFF).
 * UIApp ei avaa omaa DB-yhteyttä vaan välittää kutsut ProcessingAppin sisäisille
 * rajapinnoille (`/api/internal/admin/api-avaimet`). Pääkäyttäjävaltuutus tehdään
 * server-funktioiden `adminFnMiddleware`-portilla; tämä moduuli vain välittää
 * kutsut entra-otsakkeineen ja jäsentää JSONin.
 */

import type { ApiAvainLuotu, ApiAvainMeta } from "@ostu/models";
import { logger } from "@ostu/utils";
import { processingAppFetch } from "~/api/fetchUtils";

const ENDPOINT = "/api/internal/admin/api-avaimet";
const TIMEOUT_MS = 10_000;

/** Listaa avaimet metatietoineen. Heittää, jos upstream ei vastaa. */
export async function readApiAvaimet(entra: Record<string, string>): Promise<ApiAvainMeta[]> {
  const res = await processingAppFetch(
    ENDPOINT,
    { method: "GET", headers: { ...entra, Accept: "application/json" } },
    TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  return (await res.json()) as ApiAvainMeta[];
}

export type CreateApiAvainOutcome =
  | { ok: true; luotu: ApiAvainLuotu }
  | { ok: false; status: 502; upstreamStatus?: number };

/** Luo uusi avain. Palauttaa selväkielisen avaimen kertaalleen. */
export async function createApiAvain(
  kuvaus: string | null,
  entra: Record<string, string>,
): Promise<CreateApiAvainOutcome> {
  if (!entra["x-entra-oid"]) {
    logger.warn("API-avaimet (admin): x-entra-oid puuttuu — ProcessingApp hylkää luonnin (401).");
  }
  const res = await processingAppFetch(
    ENDPOINT,
    {
      method: "POST",
      headers: { ...entra, "Content-Type": "application/json" },
      body: JSON.stringify({ kuvaus }),
    },
    TIMEOUT_MS,
  );
  if (!res.ok) {
    logger.error(`API-avaimet (admin): luonti epäonnistui status=${res.status}`);
    return { ok: false, status: 502, upstreamStatus: res.status };
  }
  return { ok: true, luotu: (await res.json()) as ApiAvainLuotu };
}

export type RevokeApiAvainOutcome =
  | { ok: true }
  | { ok: false; status: 404 }
  | { ok: false; status: 502; upstreamStatus?: number };

/** Kumoaa avaimen pehmeästi. */
export async function revokeApiAvain(
  id: number,
  entra: Record<string, string>,
): Promise<RevokeApiAvainOutcome> {
  const res = await processingAppFetch(
    `${ENDPOINT}/${id}`,
    { method: "DELETE", headers: { ...entra, Accept: "application/json" } },
    TIMEOUT_MS,
  );
  if (res.ok) return { ok: true };
  if (res.status === 404) return { ok: false, status: 404 };
  logger.error(`API-avaimet (admin): kumoaminen epäonnistui status=${res.status}`);
  return { ok: false, status: 502, upstreamStatus: res.status };
}
