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

import { TilastoAikavali } from "@ostu/models";

const POSITIIVINEN_KOKONAISLUKU_RE = /^\d+$/;

/**
 * Jäsentää polkuparametrin tiukasti positiiviseksi kokonaisluvuksi: koko
 * merkkijonon on oltava numeroita ja arvon turvallinen kokonaisluku > 0.
 * Palauttaa `null` virheelliselle (ei esim. 0:aa tai osittaista parsea).
 */
export function parsePositiveIntParam(raw: string): number | null {
  if (!POSITIIVINEN_KOKONAISLUKU_RE.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return value;
}

/**
 * Jäsentää polkuparametrin `$tutkintoId` tiukasti (positiivinen kokonaisluku).
 * Ei koskaan palauta arvoa 0 tai osittaista parsea.
 */
export function parseTutkintoIdParam(raw: string): { ok: true; value: number } | { ok: false } {
  const value = parsePositiveIntParam(raw);
  return value === null ? { ok: false } : { ok: true, value };
}

/** JSON-vastaus virheelliselle tai tuntemattomalle `$tutkintoId`-polkuparametrille (400). */
export function invalidTutkintoIdBody(): string {
  return JSON.stringify({ error: "Invalid tutkintoId" });
}

/**
 * Lukee valinnaisen profiilirajauksen (`profiiliId`) pyynnön URL:sta. Puuttuva
 * tai tyhjä arvo = ei rajausta (`null`); muu kuin positiivinen kokonaisluku on virhe.
 */
export function parseProfiiliId(
  request: Request,
): { ok: true; value: number | null } | { ok: false; error: string } {
  const raw = new URL(request.url).searchParams.get("profiiliId");
  if (raw == null || raw === "") return { ok: true, value: null };
  const value = parsePositiveIntParam(raw);
  return value === null ? { ok: false, error: "Invalid profiiliId" } : { ok: true, value };
}

/** Lukee ja validoi tilastojen aikaväliparametrit (`alku`/`loppu`) pyynnön URL:sta. */
export function parseAikavali(
  request: Request,
): { ok: true; value: TilastoAikavali } | { ok: false; error: string } {
  const url = new URL(request.url);
  const alku = url.searchParams.get("alku");
  const loppu = url.searchParams.get("loppu");
  const parsed = TilastoAikavali.safeParse({
    alku: alku ?? undefined,
    loppu: loppu ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, error: "Virheellinen aikaväli (odotettu muoto YYYY-MM-DD)" };
  }
  // Jos molemmat annettu, alku ei saa olla loppua myöhemmin.
  if (parsed.data.alku && parsed.data.loppu && parsed.data.alku > parsed.data.loppu) {
    return { ok: false, error: "Aikavälin alku on loppua myöhemmin" };
  }
  return { ok: true, value: parsed.data };
}
