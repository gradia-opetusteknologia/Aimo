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
 * Hallintanäkymän tilastojen palvelinpuolen luku (BFF). Hakee aggregoidut
 * tilastot SUORAAN ProcessingAppin sisäisistä rajapinnoista.
 * Pääkäyttäjävaltuutus tehdään server-funktioiden `adminFnMiddleware`-portilla;
 * tämä moduuli vain välittää kutsut ja jäsentää JSONin.
 */

import type {
  HaastatteluTilastoRivi,
  TilastoAikavali,
  TilastoTutkintoValinta,
  TutkintoKayttajamaaraRivi,
  TutkintoYhteenveto,
} from "@ostu/models";
import { processingAppFetch } from "~/api/fetchUtils";

/** Lyhyt aikakatkaisu: hallintanäkymä ei saa roikkua jos ProcessingApp on alhaalla. */
const TIMEOUT_MS = 15_000;
const BASE = "/api/internal/admin/tilastot";

/** Tilastohaun virhe upstream-statuksineen, jotta server-fn voi mapata vastauksen. */
export class TilastoUpstreamError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "TilastoUpstreamError";
  }
}

function tilastoQuery(aikavali?: TilastoAikavali, profiiliId?: number | null): string {
  const p = new URLSearchParams();
  if (aikavali?.alku) p.set("alku", aikavali.alku);
  if (aikavali?.loppu) p.set("loppu", aikavali.loppu);
  if (profiiliId) p.set("profiiliId", String(profiiliId));
  const s = p.toString();
  return s ? `?${s}` : "";
}

async function getJson<T>(path: string): Promise<T> {
  const res = await processingAppFetch(
    path,
    { method: "GET", headers: { Accept: "application/json" } },
    TIMEOUT_MS,
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    let message = `ProcessingApp vastasi statuksella ${res.status}`;
    try {
      const parsed = JSON.parse(detail);
      if (parsed?.error) message = String(parsed.error);
    } catch {
      // detail ei ollut JSONia; käytetään oletusviestiä
    }
    throw new TilastoUpstreamError(res.status, message);
  }
  return (await res.json()) as T;
}

/** Tutkinnon valintalista (yhteenveto-/haastattelunäkymän pudotusvalikko). */
export function readTilastotTutkinnot(): Promise<TilastoTutkintoValinta[]> {
  return getJson<TilastoTutkintoValinta[]>(`${BASE}/tutkinnot`);
}

/** Tutkintojen käyttäjämäärät osaamisaloittain ja profiileittain. */
export function readKayttajamaarat(
  aikavali?: TilastoAikavali,
): Promise<TutkintoKayttajamaaraRivi[]> {
  return getJson<TutkintoKayttajamaaraRivi[]>(`${BASE}/kayttajamaarat${tilastoQuery(aikavali)}`);
}

/** Tutkinnon koostetut tilastot (yhteenvetonäkymä), valinnaisesti profiiliin rajattuna. */
export function readYhteenveto(
  tutkintoId: number,
  aikavali?: TilastoAikavali,
  profiiliId?: number | null,
): Promise<TutkintoYhteenveto> {
  return getJson<TutkintoYhteenveto>(
    `${BASE}/yhteenveto/${tutkintoId}${tilastoQuery(aikavali, profiiliId)}`,
  );
}

/** Kaikkien tilastoitujen tutkintojen koostetut tilastot tutkintolistan järjestyksessä. */
export function readYhteenvedot(aikavali?: TilastoAikavali): Promise<TutkintoYhteenveto[]> {
  return getJson<TutkintoYhteenveto[]>(`${BASE}/yhteenvedot${tilastoQuery(aikavali)}`);
}

/** Tutkinnon anonyymit haastattelukohtaiset rivit, valinnaisesti profiiliin rajattuna. */
export function readHaastattelut(
  tutkintoId: number,
  aikavali?: TilastoAikavali,
  profiiliId?: number | null,
): Promise<HaastatteluTilastoRivi[]> {
  return getJson<HaastatteluTilastoRivi[]>(
    `${BASE}/haastattelut/${tutkintoId}${tilastoQuery(aikavali, profiiliId)}`,
  );
}
