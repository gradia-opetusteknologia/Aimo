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

import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { logger } from "@ostu/utils";
import { createMigrationPool } from "./pg-pool.js";

/**
 * Ensure checkpointer tables exist using the migration pool (idempotent).
 * Safe to run before app pool initialization.
 */
export async function ensureCheckpointerSchemaSetup(existingPool) {
  const shouldSetup =
    process.env.LANGGRAPH_CHECKPOINTER_SETUP === "true" || process.env.NODE_ENV === "development";
  if (!shouldSetup) return;

  const schema = process.env.LANGGRAPH_SCHEMA || "public";
  logger.info("Setting up checkpointer");

  const migPool = existingPool || (await createMigrationPool());
  const createdPool = !existingPool;
  try {
    const setupSaver = new PostgresSaver(migPool, undefined, { schema });
    await setupSaver.setup();
  } finally {
    if (createdPool) {
      try {
        await migPool.end();
      } catch {}
    }
  }
}
