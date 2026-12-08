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
 * Hallintanäkymän muutoshistorian palvelinpuolen luku (BFF). Hakee
 * konfiguraatiomuutosten yhtenäisen lokin SUORAAN ProcessingAppin sisäisestä
 * rajapinnasta. Pääkäyttäjävaltuutus tehdään server-funktioiden
 * `adminFnMiddleware`-portilla; tämä moduuli vain välittää kutsun ja jäsentää JSONin.
 */

import type { MuutoshistoriaParams, MuutoshistoriaTulos } from "@ostu/models";
import { processingAppFetch } from "~/api/fetchUtils";

/** Lyhyt aikakatkaisu: hallintanäkymä ei saa roikkua jos ProcessingApp on alhaalla. */
const TIMEOUT_MS = 15_000;
const BASE = "/api/internal/admin/muutoshistoria";

/** Muutoshistorian haun virhe upstream-statuksineen, jotta server-fn voi mapata vastauksen. */
export class MuutoshistoriaUpstreamError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "MuutoshistoriaUpstreamError";
  }
}

function buildQuery(params: MuutoshistoriaParams): string {
  const p = new URLSearchParams();
  if (params.kohdealue) p.set("kohdealue", params.kohdealue);
  if (params.alku) p.set("alku", params.alku);
  if (params.loppu) p.set("loppu", params.loppu);
  if (params.limit != null) p.set("limit", String(params.limit));
  if (params.offset != null) p.set("offset", String(params.offset));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Hakee konfiguraatiomuutosten lokin (uusin ensin, suodatuksin ja sivutuksin). */
export async function readMuutoshistoria(
  params: MuutoshistoriaParams,
): Promise<MuutoshistoriaTulos> {
  const res = await processingAppFetch(
    `${BASE}${buildQuery(params)}`,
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
    throw new MuutoshistoriaUpstreamError(res.status, message);
  }
  return (await res.json()) as MuutoshistoriaTulos;
}
