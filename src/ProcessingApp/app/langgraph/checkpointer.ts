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
import { createMigrationPool } from "../../server/pg-pool.js";

declare global {
  var __langgraphCheckpointer: PostgresSaver | undefined;
}

const __listeners: Array<() => void> = [];

async function createSaver(schema: string) {
  const g = globalThis as { __appPgPool?: ConstructorParameters<typeof PostgresSaver>[0] };
  const pool = g.__appPgPool;
  if (!pool)
    throw new Error("App PG pool not initialized. Initialize DB pool before initCheckpointer().");
  const saver = new PostgresSaver(pool, undefined, { schema });
  return saver;
}

async function refreshCheckpointerInternal() {
  for (const fn of __listeners) {
    try {
      fn();
    } catch {}
  }
}

export function onCheckpointerRefreshed(listener: () => void): () => void {
  __listeners.push(listener);
  return () => {
    const idx = __listeners.indexOf(listener);
    if (idx >= 0) __listeners.splice(idx, 1);
  };
}

export async function forceRefreshCheckpointer(): Promise<void> {
  await refreshCheckpointerInternal();
}

export async function initCheckpointer(): Promise<PostgresSaver> {
  let checkpointer = globalThis.__langgraphCheckpointer;
  if (!checkpointer) {
    const schema = process.env.LANGGRAPH_SCHEMA || "public";
    checkpointer = await createSaver(schema);
    logger.debug("checkpointer schema: ", schema);
    globalThis.__langgraphCheckpointer = checkpointer;
  }
  return checkpointer;
}

export async function ensureCheckpointerSchemaSetup(): Promise<void> {
  const shouldSetup =
    process.env.LANGGRAPH_CHECKPOINTER_SETUP === "true" || process.env.NODE_ENV === "development";
  if (!shouldSetup) return;
  const schema = process.env.LANGGRAPH_SCHEMA || "public";
  logger.info("Alustetaan checkpointer");
  const migPool = await createMigrationPool();
  try {
    const setupSaver = new PostgresSaver(migPool, undefined, { schema });
    await setupSaver.setup();
  } finally {
    try {
      await migPool.end();
    } catch {}
  }
}

export function getCheckpointer(): PostgresSaver {
  const cp = globalThis.__langgraphCheckpointer;
  if (!cp)
    throw new Error("LangGraph checkpointer not initialized. Call initCheckpointer() first.");
  return cp;
}

export type { PostgresSaver };
