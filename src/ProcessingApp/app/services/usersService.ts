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

import type { KayttajaProfiili, Kieli } from "@ostu/models";
import { sql } from "drizzle-orm";
import { database } from "../database/context";

/**
 * Resolvoi `EntraOid → AimoUserId`. Jos käyttäjää ei vielä ole, luodaan
 * uusi rivi `aimo_users`-tauluun. Viimeisin nähty `EntraUpn` ja
 * `last_seen_at` päivitetään aina.
 *
 * `EntraOid` normalisoidaan pieniksi kirjaimiksi ennen tallennusta: se on
 * GUID, jolle kirjainkoko on merkityksetön, mutta `ON CONFLICT ("entra_oid")`
 * on kirjainkokoherkkä. Ilman normalisointia eri kirjainkoossa saapuva OID
 * loisi käyttäjälle uuden rivin, jolloin aiemmat istunnot ja raportit
 * katoaisivat näkyvistä (ne on sidottu `aimo_user_id`:hen). Olemassa olevat
 * rivit on normalisoitu migraatiossa `0001_normalisoi_entra_oid`.
 *
 * @returns `AimoUserId` (UUID merkkijonona)
 */
export async function resolveAimoUser(entraOid: string, entraUpn: string | null): Promise<string> {
  const db = database();
  const oid = entraOid.trim().toLowerCase();
  const result = await db.execute(sql`
    INSERT INTO "aimo_users" ("entra_oid", "entra_upn")
    VALUES (${oid}, ${entraUpn})
    ON CONFLICT ("entra_oid") DO UPDATE SET
      "entra_upn" = COALESCE(EXCLUDED."entra_upn", "aimo_users"."entra_upn"),
      "last_seen_at" = now()
    RETURNING "aimo_user_id"
  `);
  const row = (result.rows?.[0] as { aimo_user_id?: string }) ?? {};
  if (!row.aimo_user_id) {
    throw new Error("resolveAimoUser: aimo_user_id puuttuu vastauksesta");
  }
  return String(row.aimo_user_id);
}

function normalizeKieli(value: unknown): Kieli | null {
  return value === "fi" || value === "sv" || value === "en" ? value : null;
}

/** `aimo_users`-rivin perustiedot GDPR-tietopyyntöä varten. */
export interface AimoUserPerustiedot {
  aimoUserId: string;
  entraOid: string;
  entraUpn: string | null;
  uiKieli: Kieli | null;
  kyselyKieli: Kieli | null;
  createdAt: string;
  lastSeenAt: string;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return value == null ? "" : String(value);
}

/**
 * Hakee käyttäjät annetulla tunnisteella GDPR-tietopyyntöä varten.
 * Sopii sekä `EntraOid`- että `EntraUpn`-syötteelle. **Vain luku** — toisin
 * kuin `resolveAimoUser`, tämä ei luo uutta riviä (pääkäyttäjä saa selkeän
 * "ei löytynyt" -tuloksen olemattomalle tunnisteelle). `EntraUpn` ei ole
 * uniikki, joten palautetaan kaikki osumat (yleensä 0 tai 1).
 *
 * Vertailu on kirjainkoosta riippumaton: Entra palauttaa UPN:n ja OID:n
 * vaihtelevalla kirjainkoolla, joten tallennettu arvo voi olla eri kirjainkoossa
 * kuin pääkäyttäjän syöttämä tunniste.
 */
export async function haeKayttajatTunnisteella(tunniste: string): Promise<AimoUserPerustiedot[]> {
  const arvo = tunniste.trim().toLowerCase();
  if (!arvo) return [];
  const db = database();
  const result = await db.execute(sql`
    SELECT "aimo_user_id", "entra_oid", "entra_upn", "ui_kieli", "kysely_kieli",
           "created_at", "last_seen_at"
    FROM "aimo_users"
    WHERE lower("entra_oid") = ${arvo} OR lower("entra_upn") = ${arvo}
    ORDER BY "last_seen_at" DESC
  `);
  const rows = (result.rows ?? []) as Record<string, unknown>[];
  return rows.map((r) => ({
    aimoUserId: String(r.aimo_user_id),
    entraOid: r.entra_oid == null ? "" : String(r.entra_oid),
    entraUpn: r.entra_upn == null ? null : String(r.entra_upn),
    uiKieli: normalizeKieli(r.ui_kieli),
    kyselyKieli: normalizeKieli(r.kysely_kieli),
    createdAt: toIso(r.created_at),
    lastSeenAt: toIso(r.last_seen_at),
  }));
}

/**
 * Lukee käyttäjän tallennetut kieliasetukset (`ui_kieli`, `kysely_kieli`). Palauttaa
 * `null`-arvot, jos käyttäjä ei ole vielä valinnut.
 */
export async function getKieliasetukset(
  aimoUserId: string,
): Promise<{ uiKieli: Kieli | null; kyselyKieli: Kieli | null }> {
  const db = database();
  const result = await db.execute(sql`
    SELECT "ui_kieli", "kysely_kieli"
    FROM "aimo_users"
    WHERE "aimo_user_id" = ${aimoUserId}
  `);
  const row = (result.rows?.[0] as { ui_kieli?: unknown; kysely_kieli?: unknown }) ?? {};
  return {
    uiKieli: normalizeKieli(row.ui_kieli),
    kyselyKieli: normalizeKieli(row.kysely_kieli),
  };
}

/**
 * Päivittää käyttäjän kieliasetukset. Päivittää vain ne sarakkeet, joille on
 * annettu arvo (UI lähettää joko `uiKieli`:n tai `kyselyKieli`:n kerrallaan).
 */
export async function paivitaKieliasetukset(
  aimoUserId: string,
  asetukset: { uiKieli?: Kieli; kyselyKieli?: Kieli },
): Promise<void> {
  const db = database();
  if (asetukset.uiKieli !== undefined) {
    await db.execute(sql`
      UPDATE "aimo_users" SET "ui_kieli" = ${asetukset.uiKieli}
      WHERE "aimo_user_id" = ${aimoUserId}
    `);
  }
  if (asetukset.kyselyKieli !== undefined) {
    await db.execute(sql`
      UPDATE "aimo_users" SET "kysely_kieli" = ${asetukset.kyselyKieli}
      WHERE "aimo_user_id" = ${aimoUserId}
    `);
  }
}

/**
 * Kokoaa käyttäjän profiilin (näytettävä `EntraUpn` + kieliasetukset) yhdellä
 * kutsulla. Käytetään `GET /api/internal/kayttaja/oma` -reitiltä.
 */
export async function getKayttajaProfiili(
  aimoUserId: string,
  entraUpn: string | null,
): Promise<KayttajaProfiili> {
  const { uiKieli, kyselyKieli } = await getKieliasetukset(aimoUserId);
  return { entraUpn, uiKieli, kyselyKieli };
}
