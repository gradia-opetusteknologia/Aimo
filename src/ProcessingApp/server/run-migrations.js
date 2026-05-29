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

import { readFile } from "node:fs/promises";
import path from "node:path";
import { logger } from "@ostu/utils";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createMigrationPool } from "./pg-pool.js";

const MIGRATIONS_FOLDER = process.env.DRIZZLE_MIGRATIONS_FOLDER || "drizzle";
const APP_SCHEMA = process.env.APP_SCHEMA || "public";
const LOG_LEVEL = process.env.DB_MIGRATIONS_LOG_LEVEL || "summary";

function logDebug(...args) {
  if (LOG_LEVEL === "verbose") logger.info(...args);
}
function logInfo(...args) {
  if (LOG_LEVEL !== "silent") logger.info(...args);
}

const YELLOW = "\x1b[33m";
const RESET = "\x1b[0m";

export async function runMigrations(existingPool) {
  const DB_CONNECT_RETRIES = process.env.DB_CONNECT_RETRIES
    ? parseInt(process.env.DB_CONNECT_RETRIES, 10)
    : 3;
  const isInfinite = DB_CONNECT_RETRIES === 0;
  const delayMs = 5000;

  logDebug(
    `Preparing to run Drizzle migrations from folder "${MIGRATIONS_FOLDER}" (schema: ${APP_SCHEMA}, maxRetries: ${isInfinite ? "infinite" : DB_CONNECT_RETRIES})...`,
  );

  let attempts = 0;
  while (true) {
    attempts++;
    let client;
    let createdPool = false;
    try {
      logger.info(`Attempting DB Migration connect (Attempt ${attempts})...`);

      const pool = existingPool || (await createMigrationPool());
      if (!existingPool) createdPool = true;
      client = pool;

      await pool.query("SELECT 1");
      const db = drizzle(pool);
      const before = await listAppliedMigrationsSafe(client);
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
      const after = await listAppliedMigrationsSafe(client);
      await printAppliedMigrationsDelta(before, after, MIGRATIONS_FOLDER);
      logDebug("Drizzle migrations completed successfully.");

      if (createdPool) {
        try {
          await client.end();
        } catch {}
      }
      return;
    } catch (error) {
      const maxAttempts = isInfinite ? "infinity" : DB_CONNECT_RETRIES;
      logger.error(`Migration attempt ${attempts}/${maxAttempts} failed.`, error?.message || error);

      if (!isInfinite && attempts >= DB_CONNECT_RETRIES) {
        logger.error("Exhausted migration retry attempts. Aborting.");
        throw error;
      }

      logDebug(`Retrying migrations in ${Math.round(delayMs / 1000)}s...`);
      await new Promise((res) => setTimeout(res, delayMs));
    } finally {
      if (client && createdPool) {
        try {
          await client.end();
        } catch {}
      }
    }
  }
}

async function listAppliedMigrationsSafe(client) {
  try {
    const { rows } = await client.query(
      `select id, hash, created_at from drizzle.__drizzle_migrations order by created_at asc`,
    );
    return rows?.map((r) => ({ id: r.id, hash: r.hash, created_at: r.created_at })) || [];
  } catch {
    return [];
  }
}

async function printAppliedMigrationsDelta(before, after, migrationsFolder) {
  const beforeSet = new Set(before.map((m) => `${m.id}:${m.hash}`));
  const applied = after.filter((m) => !beforeSet.has(`${m.id}:${m.hash}`));
  if (LOG_LEVEL === "silent") return;
  if (applied.length === 0) {
    if (LOG_LEVEL !== "silent") logger.info(`${YELLOW}No new migrations applied.${RESET}`);
    return;
  }

  const fromIdx = before.length;
  const toIdx = after.length;
  const filenames = await resolveAppliedFilenames(migrationsFolder, fromIdx, toIdx);
  logger.info(`${YELLOW}Applied ${applied.length} migration(s):${RESET}`);
  if (filenames.length === applied.length) {
    for (const name of filenames) {
      logger.info(`${YELLOW}- ${name}${RESET}`);
    }
  } else {
    for (const m of applied) {
      logger.info(`${YELLOW}- ${m.id} (${m.hash})${RESET}`);
    }
  }
}

async function resolveAppliedFilenames(migrationsFolder, fromIdx, toIdx) {
  try {
    const journalPath = path.join(migrationsFolder, "meta", "_journal.json");
    const raw = await readFile(journalPath, "utf8");
    const data = JSON.parse(raw);
    const entries = Array.isArray(data?.entries) ? data.entries : [];
    const slice = entries.slice(fromIdx, toIdx);
    return slice
      .map((e) => (e && typeof e.tag === "string" ? `${e.tag}.sql` : null))
      .filter(Boolean);
  } catch {
    return [];
  }
}
