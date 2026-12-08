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
 * Migratoitu PGlite-database (WASM-Postgres) palvelutesteille. Palvelut ajetaan
 * samassa `DatabaseContext`-skoopissa kuin tuotannossa, joten testattava SQL on
 * täsmälleen tuotannon SQL ilman mockeja.
 *
 * Kutsu `luoTestiDatabase()` testitiedoston ylätasolla: se rekisteröi
 * `beforeAll`-koukun (käynnistys + migraatiot) ja `afterAll`-koukun (sulku).
 * Yksi instanssi per testitiedosto; testit eristetään omilla käyttäjillä
 * (`kayttaja()`) tai omilla tunnisteilla, koska database ei nollaudu testien välillä.
 *
 * Tunnetut rajat:
 *  - PGlite on yksiyhteyksinen: rinnakkaisuutta, lukituksia ja kilpatilanteita
 *    ei voi testata tällä.
 *  - Taulut luodaan `public`-skeemaan; `search_path`-skeemaa valvoo
 *    `test/database/migraatiot.test.ts`.
 *  - Tulostyypit voivat poiketa node-postgresista (esim. `rowCount` on PGlitellä
 *    `affectedRows`), joten palvelukoodin tulee käyttää `RETURNING`-rivejä.
 */

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll } from "vitest";
import { DatabaseContext } from "../../app/database/context";
import { resolveAimoUser } from "../../app/services/usersService";

/** Suhteessa `ProcessingApp/`-juureen, josta Vitest ajetaan (`bun run u-test`). */
const DRIZZLE_DIR = "./drizzle";

/** PGliten käynnistys + migraatio kestää selvästi yli Vitestin oletusaikakatkaisun. */
export const DB_TIMEOUT_MS = 120_000;

/** Deterministinen Entra OID testikäyttäjälle. */
export function testiOid(nimi: string): string {
  return `00000000-0000-4000-8000-${nimi.padStart(12, "0")}`;
}

export interface TestiDatabase {
  /** Ajaa `fn`:n `DatabaseContext`-skoopissa PGlite-databasea vasten. */
  withDatabase<T>(fn: () => Promise<T>): Promise<T>;
  /** Raaka SQL fixtureille ja tarkistuksille palvelukerroksen ohi. */
  query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<R[]>;
  /** Luo (tai palauttaa) testikäyttäjän ja palauttaa sen `aimoUserId`:n. */
  kayttaja(nimi: string): Promise<string>;
}

export function luoTestiDatabase(): TestiDatabase {
  let client: PGlite | undefined;
  let db: unknown;

  beforeAll(async () => {
    client = await PGlite.create();
    const pgDb = drizzle(client);
    await migrate(pgDb, { migrationsFolder: DRIZZLE_DIR });
    db = pgDb;
  }, DB_TIMEOUT_MS);

  afterAll(async () => {
    await client?.close();
  });

  function valmis(): PGlite {
    if (!client || !db) throw new Error("Testidatabase ei ole käynnissä (beforeAll ei ajettu)");
    return client;
  }

  const withDatabase: TestiDatabase["withDatabase"] = (fn) => {
    valmis();
    // Konteksti on tyypitetty `NodePgDatabase`ksi; PGliten drizzle-instanssi on
    // query-rajapinnaltaan yhteensopiva.
    return DatabaseContext.run(db as any, fn);
  };

  return {
    withDatabase,
    async query(sql, params) {
      const res = await valmis().query(sql, params);
      return res.rows as never;
    },
    kayttaja(nimi) {
      return withDatabase(() => resolveAimoUser(`testi-${nimi}`, `${nimi}@aimo.test`));
    },
  };
}
