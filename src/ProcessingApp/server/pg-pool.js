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

import { logger } from "@ostu/utils";
import pg from "pg";
import { acquireAzurePgAccessToken } from "./azure-pg-auth.js";

let appPool /** @type {pg.Pool | undefined} */;

function buildPoolConfig(kind = "app") {
  const isMigrate = kind === "migrate";
  const PGHOST = process.env.PGHOST || "localhost";
  const PGPORT = process.env.PGPORT ? parseInt(process.env.PGPORT, 10) : 5432;
  const PGDATABASE = process.env.PGDATABASE || undefined;
  const APP_SCHEMA = process.env.APP_SCHEMA || "public";
  const useMi = !!process.env.AZURE_UAMI_RESOURCE_ID;

  const appUser = process.env.PGAPPUSER || process.env.PGUSER || undefined;
  const appPw = process.env.PGAPPPW || process.env.PGPASSWORD || undefined;
  const migrateUser = process.env.PGMIGRATEUSER || process.env.PGAPPUSER || process.env.PGUSER;
  const migratePw = process.env.PGMIGRATEPW || process.env.PGAPPPW || process.env.PGPASSWORD;

  const cfg = {
    host: PGHOST,
    port: PGPORT,
    database: PGDATABASE,
    user: isMigrate ? migrateUser : appUser,
    max: isMigrate ? 1 : process.env.PGPOOL_MAX ? parseInt(process.env.PGPOOL_MAX, 10) : 10,
    idleTimeoutMillis: process.env.PGPOOL_IDLE_MS
      ? parseInt(process.env.PGPOOL_IDLE_MS, 10)
      : 30_000,
    maxLifetimeSeconds: process.env.PGPOOL_MAX_LIFETIME_S
      ? parseInt(process.env.PGPOOL_MAX_LIFETIME_S, 10)
      : 3_000,
    ssl: process.env.PGSSLMODE
      ? { rejectUnauthorized: process.env.PGSSLMODE === "require" }
      : undefined,
    options: APP_SCHEMA ? `-c search_path=${APP_SCHEMA}` : undefined,
  };
  cfg.password = useMi
    ? async () => (await acquireAzurePgAccessToken()).token
    : isMigrate
      ? migratePw
      : appPw;

  return { cfg, APP_SCHEMA };
}

export function getAppPgPool() {
  if (!appPool) {
    const { cfg } = buildPoolConfig("app");
    const safeForLog = (() => {
      try {
        const copy = { ...cfg };
        if (typeof copy.password === "string") copy.password = "<redacted>";
        if (typeof copy.password === "function") copy.password = "<async token fetcher>";
        return JSON.stringify(copy);
      } catch {
        return "{...}";
      }
    })();
    logger.info("APP Pool Config: ", safeForLog);
    appPool = new pg.Pool(cfg);
    logger.info("Created shared pg.Pool for app database connections.");

    appPool.on("connect", (client) => {
      if (process.env.PGPOOL_LOG_CONNECT === "true") {
        logger.info("pg.Pool connect: new socket established");
      }

      const PING_IDLE_MS = process.env.PGPOOL_PING_IDLE_MS
        ? parseInt(process.env.PGPOOL_PING_IDLE_MS, 10)
        : 300000;
      const originalQuery = client.query.bind(client);
      let lastUsedAt = Date.now();

      client.query = async (...args) => {
        const now = Date.now();
        const idle = now - lastUsedAt;
        if (PING_IDLE_MS > 0 && idle > PING_IDLE_MS) {
          if (process.env.PGPOOL_LOG_PING === "true") {
            logger.info(`pg.Pool ping: idle ${idle}ms -> SELECT 1`);
          }

          await originalQuery("SELECT 1");
        }
        lastUsedAt = Date.now();
        return originalQuery(...args);
      };
    });
  }
  return appPool;
}

export async function endAppPgPool() {
  if (appPool) {
    try {
      await appPool.end();
    } catch {}
    appPool = undefined;
  }
}

export async function createMigrationPool() {
  const { cfg } = buildPoolConfig("migrate");
  if (typeof cfg.password === "function") {
    cfg.password = await cfg.password();
  }
  const safeForLog = (() => {
    try {
      const copy = { ...cfg };
      if (typeof copy.password === "string") copy.password = "<redacted>";
      return JSON.stringify(copy);
    } catch {
      return "{...}";
    }
  })();
  logger.info("Migration Pool Config: ", safeForLog);
  const pool = new pg.Pool(cfg);
  return pool;
}
