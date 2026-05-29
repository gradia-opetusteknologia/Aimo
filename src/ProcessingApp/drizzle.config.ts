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

import { defineConfig } from "drizzle-kit";

const PGHOST = process.env.PGHOST;
const PGPORT = process.env.PGPORT ? parseInt(process.env.PGPORT, 10) : 5432;
const PGDATABASE = process.env.PGDATABASE;
const PGMIGRATEUSER = process.env.PGMIGRATEUSER || process.env.PGAPPUSER || process.env.PGUSER;
const PGMIGRATEPW = process.env.PGMIGRATEPW || process.env.PGAPPPW || process.env.PGPASSWORD;

if (!PGHOST || !PGDATABASE || !PGMIGRATEUSER) {
  throw new Error("PGHOST, PGDATABASE, and PGMIGRATEUSER are required for Drizzle config");
}

export default defineConfig({
  out: "./drizzle",
  schema: "./app/database/schema.ts",
  dialect: "postgresql",
  dbCredentials: {
    host: PGHOST,
    port: PGPORT,
    database: PGDATABASE,
    user: PGMIGRATEUSER,
    password: PGMIGRATEPW,
    ssl: process.env.PGSSLMODE
      ? process.env.PGSSLMODE === "require"
        ? "require"
        : undefined
      : undefined,
  },
});
