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
// 2. Interview snapshots – haastattelut table only (retention in days)
// 3. Statistics data – haastattelu_analytiikka + cascaded tables (TTL in hours, disabled by default)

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
// 2. Interview snapshots cleanup
// ---------------------------------------------------------------------------

/**
 * Delete rows from the haastattelut table (suunnitelma, historia, raportti, raportti_pdf)
 * older than INTERVIEW_RETENTION_DAYS. Only touches the haastattelut table;
 * haastattelu_analytiikka and tunnistustulokset are left intact.
 * @param {import('pg').Pool} pool
 */
async function runInterviewCleanup(pool) {
  const enabled = (process.env.INTERVIEW_CLEANUP_ENABLED ?? "true") === "true";
  if (!enabled) {
    logger.info("Interview cleanup disabled (INTERVIEW_CLEANUP_ENABLED != true)");
    return;
  }

  const retentionDaysEnv = process.env.INTERVIEW_RETENTION_DAYS || "182";
  const retentionDays = Number.parseInt(retentionDaysEnv, 10);
  if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
    logger.warn(
      `Invalid INTERVIEW_RETENTION_DAYS '${retentionDaysEnv}', skipping interview cleanup.`,
    );
    return;
  }

  const appSchema = sanitizeIdent(process.env.APP_SCHEMA || "public");
  const threshold = new Date(Date.now() - retentionDays * 24 * 3600 * 1000);
  threshold.setUTCHours(0, 0, 0, 0);

  const ivTable = `"${appSchema}"."haastattelut"`;

  logger.info(
    `Interview cleanup: retention=${retentionDays}d, threshold=${threshold.toISOString()}`,
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const del = `
      delete from ${ivTable}
      where created_at < $1
      returning 1
    `;
    const { rows } = await client.query(del, [threshold.toISOString()]);
    const deleted = Array.isArray(rows) ? rows.length : 0;
    await client.query("COMMIT");
    logger.info(`Interview cleanup: deleted ${deleted} haastattelut row(s).`);
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {}
    throw e;
  } finally {
    client.release();
  }

  logger.info("Interview cleanup completed.");
}

// ---------------------------------------------------------------------------
// 3. Statistics cleanup (disabled by default)
// ---------------------------------------------------------------------------

/**
 * Delete haastattelu_analytiikka rows older than STATISTICS_RETENTION_HOURS.
 * FK ON DELETE CASCADE automatically removes related tunnistustulokset
 * and any remaining haastattelut rows for the same thread_id.
 * @param {import('pg').Pool} pool
 */
async function runStatisticsCleanup(pool) {
  const enabled = (process.env.STATISTICS_CLEANUP_ENABLED ?? "false") === "true";
  if (!enabled) {
    logger.info("Statistics cleanup disabled (STATISTICS_CLEANUP_ENABLED != true)");
    return;
  }

  const retentionHoursEnv = process.env.STATISTICS_RETENTION_HOURS || "4320";
  const retentionHours = Number.parseInt(retentionHoursEnv, 10);
  if (!Number.isFinite(retentionHours) || retentionHours <= 0) {
    logger.warn(
      `Invalid STATISTICS_RETENTION_HOURS '${retentionHoursEnv}', skipping statistics cleanup.`,
    );
    return;
  }

  const appSchema = sanitizeIdent(process.env.APP_SCHEMA || "public");
  const threshold = new Date(Date.now() - retentionHours * 3600 * 1000);

  const iaTable = `"${appSchema}"."haastattelu_analytiikka"`;

  logger.info(
    `Statistics cleanup: retention=${retentionHours}h, threshold=${threshold.toISOString()}`,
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
      `Statistics cleanup: deleted ${deleted} haastattelu_analytiikka row(s) (+ cascaded tunnistustulokset, haastattelut).`,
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
 * Run all database cleanup stages sequentially.
 * @param {import('pg').Pool} pool
 */
export async function runDatabaseCleanup(pool) {
  logger.info("Starting database cleanup...");

  try {
    await runCheckpointerCleanup(pool);
  } catch (e) {
    logger.error("Checkpointer cleanup failed:", e);
  }

  try {
    await runInterviewCleanup(pool);
  } catch (e) {
    logger.error("Interview cleanup failed:", e);
  }

  try {
    await runStatisticsCleanup(pool);
  } catch (e) {
    logger.error("Statistics cleanup failed:", e);
  }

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
        const dayMs = 24 * 60 * 60 * 1000;
        setTimeout(() => scheduleNext(), dayMs).unref();
      }
    }, delay).unref();
  };

  scheduleNext();
}
