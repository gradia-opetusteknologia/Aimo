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

// Scheduled database cleanup for:
// 1. LangGraph Postgres checkpointer tables (TTL in hours)
// 2. Keskeneräiset istunnot – istunnon_tila (säilytys päivinä)
// 3. Valmiit raportit – raportit (säilytys päivinä)
// 3.5 Käyttäjäidentiteetit – aimo_users (säilytys päivinä last_seen_at:sta, aina päällä)
// 4. Tilastodata – haastattelu_analytiikka + tunnistustulokset (säilytys päivinä)
//
// Useamman ProcessingApp-replikan rinnakkainen ajo estetään
// pg_advisory_lock:lla, jotta vain yksi instanssi siivoaa kerrallaan.

/** Kiinteä advisory-lock-avain tietokannan siivoukselle. */
const CLEANUP_ADVISORY_LOCK_KEY = 928374651;

import { logger } from "@ostu/utils";

/**
 * Compute milliseconds until the next occurrence of a given local time (24h clock).
 * @param {number} hour - 0..23
 * @param {number} minute - 0..59
 * @returns {number}
 */
function msUntilNextLocalTime(hour, minute) {
  const now = new Date();
  const next = new Date(now);
  next.setHours(hour, minute, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

/**
 * Sanitize a SQL identifier (schema/table) to a safe alphanumeric+underscore form.
 * @param {string} ident
 */
function sanitizeIdent(ident) {
  return (ident || "public").replace(/[^a-zA-Z0-9_]/g, "");
}

/**
 * Check if a given column exists in a table.
 * @param {import('pg').PoolClient} client
 * @param {string} schema
 * @param {string} table
 * @param {string} column
 */
async function columnExists(client, schema, table, column) {
  const q = `select 1 from information_schema.columns where table_schema=$1 and table_name=$2 and column_name=$3`;
  const { rows } = await client.query(q, [schema, table, column]);
  return Array.isArray(rows) && rows.length > 0;
}

// ---------------------------------------------------------------------------
// 1. Checkpointer cleanup
// ---------------------------------------------------------------------------

/**
 * Delete LangGraph checkpointer rows whose thread_id matches haastattelut
 * with viimeisin_aktiivisuus older than CHECKPOINTER_TTL_HOURS.
 * @param {import('pg').Pool} pool
 */
async function runCheckpointerCleanup(pool) {
  const enabled = (process.env.CHECKPOINTER_CLEANUP_ENABLED ?? "true") === "true";
  if (!enabled) {
    logger.info("Checkpointer cleanup disabled (CHECKPOINTER_CLEANUP_ENABLED != true)");
    return;
  }

  const appSchema = sanitizeIdent(process.env.APP_SCHEMA || "public");
  const lgSchema = sanitizeIdent(process.env.LANGGRAPH_SCHEMA || "public");

  const ttlHoursEnv = process.env.CHECKPOINTER_TTL_HOURS || "100";
  const ttlHours = Number.parseInt(ttlHoursEnv, 10);
  if (!Number.isFinite(ttlHours) || ttlHours <= 0) {
    logger.warn(`Invalid CHECKPOINTER_TTL_HOURS '${ttlHoursEnv}', skipping checkpointer cleanup.`);
    return;
  }

  const threshold = new Date(Date.now() - ttlHours * 3600 * 1000);

  const iaTable = `"${appSchema}"."haastattelu_analytiikka"`;
  const tables = [
    { schema: lgSchema, table: "checkpoint_writes" },
    { schema: lgSchema, table: "checkpoint_blobs" },
    { schema: lgSchema, table: "checkpoints" },
  ];

  logger.info(
    `Checkpointer cleanup: TTL=${ttlHours}h, threshold=${threshold.toISOString()}, langgraph_schema=${lgSchema}`,
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const t of tables) {
      const full = `"${t.schema}"."${t.table}"`;
      const hasThreadId = await columnExists(client, t.schema, t.table, "thread_id");
      if (!hasThreadId) continue;

      const del = `
        delete from ${full} as tgt
        using ${iaTable} as ia
        where tgt.thread_id = ia.thread_id
          and ia.viimeisin_aktiivisuus < $1
        returning 1
      `;
      const { rows } = await client.query(del, [threshold.toISOString()]);
      const deleted = Array.isArray(rows) ? rows.length : 0;
      logger.info(`Checkpointer cleanup: deleted ${deleted} row(s) from ${t.schema}.${t.table}`);
    }
    await client.query("COMMIT");
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {}
    throw e;
  } finally {
    client.release();
  }

  logger.info("Checkpointer cleanup completed.");
}

// ---------------------------------------------------------------------------
// 2. Keskeneräisten istuntojen siivous (istunnon_tila)
// ---------------------------------------------------------------------------

/**
 * Poistaa `istunnon_tila`-rivit, joita ei ole päivitetty
 * `AIMO_SESSION_RETENTION_DAYS` päivään (oletus 180 ~ 6 kk).
 * @param {import('pg').Pool} pool
 */
async function runSessionCleanup(pool) {
  const enabled = (process.env.SESSION_CLEANUP_ENABLED ?? "true") === "true";
  if (!enabled) {
    logger.info("Session cleanup disabled (SESSION_CLEANUP_ENABLED != true)");
    return;
  }

  const retentionDaysEnv = process.env.AIMO_SESSION_RETENTION_DAYS || "180";
  const retentionDays = Number.parseInt(retentionDaysEnv, 10);
  if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
    logger.warn(
      `Invalid AIMO_SESSION_RETENTION_DAYS '${retentionDaysEnv}', skipping session cleanup.`,
    );
    return;
  }

  const appSchema = sanitizeIdent(process.env.APP_SCHEMA || "public");
  const threshold = new Date(Date.now() - retentionDays * 24 * 3600 * 1000);
  threshold.setUTCHours(0, 0, 0, 0);

  const table = `"${appSchema}"."istunnon_tila"`;

  logger.info(`Session cleanup: retention=${retentionDays}d, threshold=${threshold.toISOString()}`);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const del = `delete from ${table} where updated_at < $1 returning 1`;
    const { rows } = await client.query(del, [threshold.toISOString()]);
    const deleted = Array.isArray(rows) ? rows.length : 0;
    await client.query("COMMIT");
    logger.info(`Session cleanup: deleted ${deleted} istunnon_tila row(s).`);
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {}
    throw e;
  } finally {
    client.release();
  }

  logger.info("Session cleanup completed.");
}

// ---------------------------------------------------------------------------
// 3. Valmiiden raporttien siivous (raportit)
// ---------------------------------------------------------------------------

/**
 * Poistaa `raportit`-rivit, jotka ovat valmistuneet yli
 * `AIMO_REPORT_RETENTION_DAYS` päivää sitten (oletus 180 ~ 6 kk).
 * Poistetusta raportista ei jää käyttäjälle näkyvää merkintää.
 * @param {import('pg').Pool} pool
 */
async function runReportCleanup(pool) {
  const enabled = (process.env.REPORT_CLEANUP_ENABLED ?? "true") === "true";
  if (!enabled) {
    logger.info("Report cleanup disabled (REPORT_CLEANUP_ENABLED != true)");
    return;
  }

  const retentionDaysEnv = process.env.AIMO_REPORT_RETENTION_DAYS || "180";
  const retentionDays = Number.parseInt(retentionDaysEnv, 10);
  if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
    logger.warn(
      `Invalid AIMO_REPORT_RETENTION_DAYS '${retentionDaysEnv}', skipping report cleanup.`,
    );
    return;
  }

  const appSchema = sanitizeIdent(process.env.APP_SCHEMA || "public");
  const threshold = new Date(Date.now() - retentionDays * 24 * 3600 * 1000);
  threshold.setUTCHours(0, 0, 0, 0);

  const table = `"${appSchema}"."raportit"`;

  logger.info(`Report cleanup: retention=${retentionDays}d, threshold=${threshold.toISOString()}`);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const del = `delete from ${table} where valmistunut_at < $1 returning 1`;
    const { rows } = await client.query(del, [threshold.toISOString()]);
    const deleted = Array.isArray(rows) ? rows.length : 0;
    await client.query("COMMIT");
    logger.info(`Report cleanup: deleted ${deleted} raportit row(s).`);
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {}
    throw e;
  } finally {
    client.release();
  }

  logger.info("Report cleanup completed.");
}

// ---------------------------------------------------------------------------
// 3.5 Käyttäjäidentiteettien siivous (aimo_users)
// ---------------------------------------------------------------------------

/**
 * Poistaa vanhentuneet, datattomat `aimo_users`-rivit (GDPR: ei jätetä orpoa
 * `EntraOid -> AimoUserId` -mappausta pyörimään loputtomiin). Säilytysaika
 * `AIMO_USER_RETENTION_DAYS` (oletus 180 ~ 6 kk) lasketaan `last_seen_at`:sta,
 * joka päivittyy joka kirjautumisella — aktiivista käyttäjää ei siis koskaan
 * poisteta. Poisto kohdistuu vain käyttäjiin, joilla ei ole enää keskeneräistä
 * istuntoa eikä raporttia (sisältö siivotaan omissa vaiheissaan ensin).
 *
 * Poikkeus cascaden no-op-luonteeseen: `kayttajan_esitiedot` on tarkoituksella
 * sidottu tämän vaiheen elinkaareen eikä siivoudu omassa vaiheessaan. Se on
 * käyttäjäprofiilin pysyvää sisältöä, jolla seuraava kysely esitäytetään, joten
 * se poistuu vasta kun koko identiteetti poistuu — cascade hoitaa sen ilman
 * erillistä ehtoa tai ympäristömuuttujaa. Rivin olemassaolo ei myöskään estä
 * käyttäjän poistoa (ei `not exists` -ehtoa alla): muuten kerran kyselyn
 * tehnyttä käyttäjää ei voisi koskaan siivota.
 *
 * Tämä vaihe on aina päällä (ei enable-lippua).
 * @param {import('pg').Pool} pool
 */
async function runUserDataCleanup(pool) {
  const retentionDaysEnv = process.env.AIMO_USER_RETENTION_DAYS || "180";
  const retentionDays = Number.parseInt(retentionDaysEnv, 10);
  if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
    logger.warn(`Invalid AIMO_USER_RETENTION_DAYS '${retentionDaysEnv}', skipping user cleanup.`);
    return;
  }

  const appSchema = sanitizeIdent(process.env.APP_SCHEMA || "public");
  const threshold = new Date(Date.now() - retentionDays * 24 * 3600 * 1000);
  threshold.setUTCHours(0, 0, 0, 0);

  const usersTable = `"${appSchema}"."aimo_users"`;
  const sessionTable = `"${appSchema}"."istunnon_tila"`;
  const reportTable = `"${appSchema}"."raportit"`;

  logger.info(`User cleanup: retention=${retentionDays}d, threshold=${threshold.toISOString()}`);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const del = `
      delete from ${usersTable} u
      where u.last_seen_at < $1
        and not exists (
          select 1 from ${sessionTable} s where s.omistaja_aimo_user_id = u.aimo_user_id)
        and not exists (
          select 1 from ${reportTable} r where r.omistaja_aimo_user_id = u.aimo_user_id)
      returning 1
    `;
    const { rows } = await client.query(del, [threshold.toISOString()]);
    const deleted = Array.isArray(rows) ? rows.length : 0;
    await client.query("COMMIT");
    logger.info(`User cleanup: deleted ${deleted} aimo_users row(s).`);
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {}
    throw e;
  } finally {
    client.release();
  }

  logger.info("User cleanup completed.");
}

// ---------------------------------------------------------------------------
// 4. Statistics cleanup
// ---------------------------------------------------------------------------

/**
 * Poistaa `haastattelu_analytiikka`-rivit, joiden viimeisin aktiivisuus on yli
 * `STATISTICS_RETENTION_DAYS` päivää vanha (oletus 1825 ~ 5 vuotta). Tilastorivit
 * eivät sisällä käyttäjätunnistetta eivätkä ole viiteavaimella kiinni
 * käyttäjässä, istunnossa tai raportissa, joten ne säilyvät henkilötiedon
 * siivouksesta riippumatta ja säilytysaika voi olla selvästi pidempi.
 * `tunnistustulokset` poistuu viiteavaimen ON DELETE CASCADE -säännöllä.
 * @param {import('pg').Pool} pool
 */
async function runStatisticsCleanup(pool) {
  const enabled = (process.env.STATISTICS_CLEANUP_ENABLED ?? "true") === "true";
  if (!enabled) {
    logger.info("Statistics cleanup disabled (STATISTICS_CLEANUP_ENABLED != true)");
    return;
  }

  const retentionDaysEnv = process.env.STATISTICS_RETENTION_DAYS || "1825";
  const retentionDays = Number.parseInt(retentionDaysEnv, 10);
  if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
    logger.warn(
      `Invalid STATISTICS_RETENTION_DAYS '${retentionDaysEnv}', skipping statistics cleanup.`,
    );
    return;
  }

  const appSchema = sanitizeIdent(process.env.APP_SCHEMA || "public");
  const threshold = new Date(Date.now() - retentionDays * 24 * 3600 * 1000);
  threshold.setUTCHours(0, 0, 0, 0);

  const iaTable = `"${appSchema}"."haastattelu_analytiikka"`;

  logger.info(
    `Statistics cleanup: retention=${retentionDays}d, threshold=${threshold.toISOString()}`,
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const del = `
      delete from ${iaTable}
      where viimeisin_aktiivisuus < $1
      returning 1
    `;
    const { rows } = await client.query(del, [threshold.toISOString()]);
    const deleted = Array.isArray(rows) ? rows.length : 0;
    await client.query("COMMIT");
    logger.info(
      `Statistics cleanup: deleted ${deleted} haastattelu_analytiikka row(s) (+ cascaded tunnistustulokset).`,
    );
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {}
    throw e;
  } finally {
    client.release();
  }

  logger.info("Statistics cleanup completed.");
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------

/**
 * Suorita siivousvaiheet annetun callbackin sisällä vain, jos advisory-lock
 * saadaan. Estää usean replikan rinnakkaisen ajon.
 * @param {import('pg').Pool} pool
 * @param {() => Promise<void>} fn
 * @returns {Promise<boolean>} `true` jos lukko saatiin ja `fn` ajettiin
 */
async function withAdvisoryLock(pool, fn) {
  const client = await pool.connect();
  try {
    const { rows } = await client.query("select pg_try_advisory_lock($1) as locked", [
      CLEANUP_ADVISORY_LOCK_KEY,
    ]);
    if (!rows?.[0]?.locked) {
      logger.info("Database cleanup: advisory lock held by another instance, skipping this run.");
      return false;
    }
    try {
      await fn();
    } finally {
      try {
        await client.query("select pg_advisory_unlock($1)", [CLEANUP_ADVISORY_LOCK_KEY]);
      } catch (e) {
        logger.warn("Database cleanup: advisory unlock failed", e);
      }
    }
    return true;
  } finally {
    client.release();
  }
}

/**
 * Run all database cleanup stages sequentially under an advisory lock.
 * @param {import('pg').Pool} pool
 */
export async function runDatabaseCleanup(pool) {
  logger.info("Starting database cleanup...");

  await withAdvisoryLock(pool, async () => {
    try {
      await runCheckpointerCleanup(pool);
    } catch (e) {
      logger.error("Checkpointer cleanup failed:", e);
    }

    try {
      await runSessionCleanup(pool);
    } catch (e) {
      logger.error("Session cleanup failed:", e);
    }

    try {
      await runReportCleanup(pool);
    } catch (e) {
      logger.error("Report cleanup failed:", e);
    }

    try {
      await runUserDataCleanup(pool);
    } catch (e) {
      logger.error("User cleanup failed:", e);
    }

    try {
      await runStatisticsCleanup(pool);
    } catch (e) {
      logger.error("Statistics cleanup failed:", e);
    }
  });

  logger.info("Database cleanup finished.");
}

/**
 * Schedule daily database cleanup at a configurable local time.
 * @param {import('pg').Pool} pool
 */
export function scheduleDatabaseCleanup(pool) {
  const hourEnv = process.env.DB_CLEANUP_LOCAL_HOUR || "2";
  const hour = Math.min(23, Math.max(0, Number.parseInt(hourEnv, 10) || 2));
  const minuteEnv = process.env.DB_CLEANUP_LOCAL_MINUTE || "0";
  const minute = Math.min(59, Math.max(0, Number.parseInt(minuteEnv, 10) || 0));

  const scheduleNext = () => {
    const delay = msUntilNextLocalTime(hour, minute);
    logger.info(
      `Scheduling database cleanup in ~${Math.round(delay / 60000)} minutes (at ~${new Date(Date.now() + delay).toString()})`,
    );
    setTimeout(async () => {
      try {
        await runDatabaseCleanup(pool);
      } catch (e) {
        logger.error("Database cleanup run failed:", e);
      } finally {
        // Minuutin viive vie kellon ajoajan ohi, jolloin seuraava ajo osuu huomiseen eikä tähän
        // samaan ajoaikaan.
        setTimeout(() => scheduleNext(), 60 * 1000).unref();
      }
    }, delay).unref();
  };

  scheduleNext();
}
