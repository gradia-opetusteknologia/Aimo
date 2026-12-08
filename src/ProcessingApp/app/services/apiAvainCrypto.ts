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
 * Raportointirajapinnan API-avainten puhtaat kryptografiset apurit.
 * Eriytetty DB:stä, jotta generointi, hashaus ja vakioaikavertailu ovat
 * yksikkötestattavissa ilman tietokantaa.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** Kiinteä etuliite: vuotanut avain on tunnistettavissa Aimon avaimeksi. */
export const API_AVAIN_PREFIX = "aimo_rk_";

/** Näytettävän etuliitteen pituus avaimen rungosta (`prefix` + N merkkiä). */
export const ETULIITE_RUNKO_PITUUS = 4;

/** SHA-256(pepper + avain) heksana. Deterministinen samalle syötteelle. */
export function laskeApiAvainHash(rawKey: string, pepper: string): string {
  return createHash("sha256").update(`${pepper}:${rawKey}`).digest("hex");
}

/**
 * Generoi uuden API-avaimen kryptografisesti turvallisesti (≥256 bittiä
 * entropiaa, `base64url`). Palauttaa selväkielisen avaimen, näytettävän
 * etuliitteen ja tallennettavan hashin.
 */
export function generoiApiAvain(pepper: string): {
  avain: string;
  etuliite: string;
  hash: string;
} {
  const body = randomBytes(32).toString("base64url");
  const avain = `${API_AVAIN_PREFIX}${body}`;
  const etuliite = `${API_AVAIN_PREFIX}${body.slice(0, ETULIITE_RUNKO_PITUUS)}`;
  return { avain, etuliite, hash: laskeApiAvainHash(avain, pepper) };
}

/**
 * Vertaa kahta heksahashia vakioajassa. Eripituiset hashit eivät
 * täsmää eikä `timingSafeEqual` saa eripituisia puskureita.
 */
export function hashitTasmaavat(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, "utf8");
  const b = Buffer.from(bHex, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Onko raaka-avain muodoltaan Aimon raportointiavain (oikea etuliite)? */
export function onApiAvaimenMuotoinen(rawKey: string | undefined | null): rawKey is string {
  return typeof rawKey === "string" && rawKey.startsWith(API_AVAIN_PREFIX);
}
