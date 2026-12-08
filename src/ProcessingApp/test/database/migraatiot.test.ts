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

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { getTableColumns, getTableName, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, describe, expect, it } from "vitest";
import * as schema from "../../app/database/schema";

const DRIZZLE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../drizzle");

/** PGliten (WASM-Postgres) käynnistys + migraatio kestää selvästi yli 5 s. */
const DB_TIMEOUT_MS = 120_000;

/**
 * Testiskeema, joka EI ole `public`. Tuotannossa taulut luodaan
 * `APP_SCHEMA`-skeemaan (`ostubot`), johon `pg-pool.js` osoittaa
 * `search_path`-asetuksella, joten migraatio on ajettava tässä testissä
 * samalla tavalla ei-oletusskeemaan.
 */
const TESTISKEEMA = "aimo_testi";

/** `pg_constraint.confdeltype` -> SQL-toiminto. */
const POISTOTOIMINNOT: Record<string, string> = {
  a: "no action",
  r: "restrict",
  c: "cascade",
  n: "set null",
  d: "set default",
};

const journal = JSON.parse(
  readFileSync(path.join(DRIZZLE_DIR, "meta", "_journal.json"), "utf8"),
) as { entries: { idx: number; tag: string; when: number }[] };

const sqlTiedostot = readdirSync(DRIZZLE_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

/** Migraatiot ajojärjestyksessä (`0000_`, `0001_`, …) sisältöineen. */
const migraatiot = sqlTiedostot.map((tiedosto) => ({
  tiedosto,
  sql: readFileSync(path.join(DRIZZLE_DIR, tiedosto), "utf8"),
}));

/**
 * Skeeman luova DDL. Data-migraatiot (esim. arvojen normalisointi) sisältävät
 * vain DML:ää, joten ne eivät osu tähän.
 */
const DDL = /create\s+(table|schema|index|type|view)|alter\s+table|drop\s+(table|column|schema)/i;

const snapshotit = readdirSync(path.join(DRIZZLE_DIR, "meta"))
  .filter((f) => f.endsWith("_snapshot.json"))
  .sort();

const taulut: PgTable[] = Object.values(schema).filter((v) => is(v, PgTable));

const odotetutTaulut = taulut.map((t) => getTableName(t)).sort();

const odotetutSarakkeet = Object.fromEntries(
  taulut.map((t) => [
    getTableName(t),
    Object.values(getTableColumns(t))
      .map((c) => c.name)
      .sort(),
  ]),
);

/**
 * Viiteavaimet muodossa `taulu(sarakkeet) -> kohdetaulu(sarakkeet) ON DELETE x`.
 * Vertailu tehdään tarkoituksella nimien sijaan rakenteella: Postgres katkaisee
 * yli 63 merkin rajoitenimet, joten nimivertailu ei olisi luotettava.
 */
function viiteavaimenTunnus(
  taulu: string,
  sarakkeet: string,
  kohdetaulu: string,
  kohdesarakkeet: string,
  poistoToiminto: string,
) {
  return `${taulu}(${sarakkeet}) -> ${kohdetaulu}(${kohdesarakkeet}) ON DELETE ${poistoToiminto}`;
}

const odotetutViiteavaimet = taulut
  .flatMap((t) =>
    getTableConfig(t).foreignKeys.map((fk) => {
      const viite = fk.reference();
      return viiteavaimenTunnus(
        getTableName(t),
        viite.columns.map((c) => c.name).join(","),
        getTableName(viite.foreignTable),
        viite.foreignColumns.map((c) => c.name).join(","),
        fk.onDelete ?? "no action",
      );
    }),
  )
  .sort();

/**
 * Migratoitu PGlite-kanta, luodaan kertaalleen ensimmäisellä pyynnöllä. Lazy-
 * alustus (eikä `beforeAll`) siksi, että kaatuva migraatio ei ohita tiedoston
 * puhtaasti tekstipohjaisia tarkistuksia — juuri ne kertovat syyn selkeimmin.
 */
let kantaPromise: Promise<PGlite> | undefined;

function kanta() {
  kantaPromise ??= (async () => {
    const client = await PGlite.create();
    await client.exec(`CREATE SCHEMA "${TESTISKEEMA}"`);
    await client.exec(`SET search_path = "${TESTISKEEMA}"`);
    await migrate(drizzle(client), { migrationsFolder: DRIZZLE_DIR });
    return client;
  })();
  return kantaPromise;
}

afterAll(async () => {
  if (kantaPromise) {
    await (await kantaPromise.catch(() => undefined))?.close();
  }
});

describe("Drizzle-migraatiot", () => {
  describe("tiedostorakenne", () => {
    it("journal ja migraatiotiedostot ovat synkassa", () => {
      expect(journal.entries.map((e) => `${e.tag}.sql`)).toEqual(sqlTiedostot);
      // Journalin idx määrää ajojärjestyksen; sen on vastattava nimen numeroa.
      expect(journal.entries.map((e) => e.idx)).toEqual(journal.entries.map((_, i) => i));
    });

    it("ensimmäinen migraatio luo perusskeeman", () => {
      // Skeema syntyy `0000_initial.sql`:stä ja kehittyy siitä eteenpäin
      // inkrementaalisilla migraatioilla.
      //
      // Aiemmin skeema pidettiin yhtenä koosteena, joka generoitiin uudelleen
      // jokaisesta muutoksesta. Se ei ole enää mahdollista: sovellus on
      // tuotantokäytössä, joten jo ajettua migraatiota ei saa kirjoittaa
      // uusiksi — drizzlen migraatiotaulu ei ajaisi muuttunutta tiedostoa
      // uudelleen, jolloin tuotantokannasta puuttuisi muutos, jonka testit ja
      // kehityskannat näkisivät olevan olemassa. Skeemamuutos lisätään siis
      // aina uutena tiedostona (`bun run db:generate --name <kuvaus>`).
      //
      // Että migraatioketju vastaa `schema.ts`:ää, todennetaan alempana
      // ("viimeisin snapshot vastaa schema.ts:ää" sekä sarake- ja
      // viiteavainvertailut migratoitua kantaa vasten).
      expect(migraatiot[0].tiedosto).toBe("0000_initial.sql");
      expect(DDL.test(migraatiot[0].sql)).toBe(true);
    });

    it("meta-kansiossa on snapshot jokaista migraatiota kohti", () => {
      expect(snapshotit).toEqual(
        sqlTiedostot.map((_, i) => `${String(i).padStart(4, "0")}_snapshot.json`),
      );
    });
  });

  describe("skeemariippumattomuus", () => {
    // `drizzle-kit generate` kirjoittaa viiteavaimet muodossa
    // `REFERENCES "public"."aimo_users"(...)`. Koska taulut luodaan
    // `search_path`-skeemaan (`APP_SCHEMA=ostubot`), skeemalla kvalifioitu
    // viittaus osoittaisi olemattomaan tauluun ja migraatio kaatuisi.
    // Prefiksit on siis poistettava jokaisesta generoidusta migraatiosta.
    // Tarkistus koskee jokaista migraatiota, ei vain skeemakoostetta: myös
    // data-migraatio kaatuisi, jos se kvalifioisi taulun väärällä skeemalla.
    it.each(
      migraatiot.flatMap((m) =>
        ["public", "ostubot", "langgraph", "drizzle"].map(
          (skeemanimi) => [m.tiedosto, skeemanimi, m.sql] as const,
        ),
      ),
    )("%s ei viittaa skeemaan %s", (_tiedosto, skeemanimi, sql) => {
      expect(sql.toLowerCase()).not.toContain(skeemanimi);
    });

    it.each(migraatiot)("$tiedosto ei luo skeemoja eikä aseta search_pathia", ({ sql }) => {
      expect(sql).not.toMatch(/create\s+schema/i);
      expect(sql).not.toMatch(/search_path/i);
    });

    it(
      "kaikki taulut syntyvät search_pathin osoittamaan skeemaan",
      async () => {
        const client = await kanta();
        const luodut = await client.query<{ table_name: string }>(
          "select table_name from information_schema.tables where table_schema = $1 order by table_name",
          [TESTISKEEMA],
        );
        expect(luodut.rows.map((r) => r.table_name)).toEqual(odotetutTaulut);
      },
      DB_TIMEOUT_MS,
    );

    it(
      "mitään ei valu public-skeemaan",
      async () => {
        const client = await kanta();
        const publicissa = await client.query(
          "select table_name from information_schema.tables where table_schema = 'public'",
        );
        expect(publicissa.rows).toEqual([]);
      },
      DB_TIMEOUT_MS,
    );
  });

  describe("vastaavuus schema.ts:n kanssa", () => {
    it(
      "migratoidun kannan sarakkeet vastaavat schema.ts:ää",
      async () => {
        const client = await kanta();
        const rivit = await client.query<{ table_name: string; column_name: string }>(
          "select table_name, column_name from information_schema.columns where table_schema = $1",
          [TESTISKEEMA],
        );
        const todelliset: Record<string, string[]> = {};
        for (const { table_name, column_name } of rivit.rows) {
          todelliset[table_name] ??= [];
          todelliset[table_name].push(column_name);
        }
        for (const taulu of Object.keys(todelliset)) {
          todelliset[taulu].sort();
        }
        expect(todelliset).toEqual(odotetutSarakkeet);
      },
      DB_TIMEOUT_MS,
    );

    it(
      "viiteavaimet ja niiden ON DELETE -toiminnot vastaavat schema.ts:ää",
      async () => {
        const client = await kanta();
        const rivit = await client.query<{
          tbl: string;
          ftbl: string;
          del: string;
          cols: string;
          fcols: string;
        }>(
          `select con.conrelid::regclass::text as tbl,
                  con.confrelid::regclass::text as ftbl,
                  con.confdeltype as del,
                  (select string_agg(a.attname, ',' order by k.ord)
                     from unnest(con.conkey) with ordinality k(attnum, ord)
                     join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as cols,
                  (select string_agg(a.attname, ',' order by k.ord)
                     from unnest(con.confkey) with ordinality k(attnum, ord)
                     join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.attnum) as fcols
             from pg_constraint con
             join pg_class c on c.oid = con.conrelid
             join pg_namespace n on n.oid = c.relnamespace
            where con.contype = 'f' and n.nspname = $1`,
          [TESTISKEEMA],
        );
        const todelliset = rivit.rows
          .map((r) =>
            viiteavaimenTunnus(r.tbl, r.cols, r.ftbl, r.fcols, POISTOTOIMINNOT[r.del] ?? r.del),
          )
          .sort();
        expect(todelliset).toEqual(odotetutViiteavaimet);
      },
      DB_TIMEOUT_MS,
    );

    it("viimeisin snapshot vastaa schema.ts:ää", async () => {
      // Nimenomaan viimeisin: se kuvaa kannan tilan kaikkien migraatioiden
      // jälkeen. Kiinteä `0000_snapshot.json` lakkaisi todentamasta schema.ts:ää
      // heti kun uusi migraatio lisätään.
      const viimeisin = snapshotit[snapshotit.length - 1];
      const snapshot = JSON.parse(readFileSync(path.join(DRIZZLE_DIR, "meta", viimeisin), "utf8"));
      const nykyinen = generateDrizzleJson(schema, snapshot.id);
      await expect(generateMigration(snapshot, nykyinen)).resolves.toEqual([]);
    });
  });
});
