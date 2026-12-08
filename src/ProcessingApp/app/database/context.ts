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

import { AsyncLocalStorage } from "node:async_hooks";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "./schema";

const g = globalThis as {
  __dbContext?: AsyncLocalStorage<NodePgDatabase<typeof schema>>;
};
g.__dbContext ??= new AsyncLocalStorage();
export const DatabaseContext: AsyncLocalStorage<NodePgDatabase<typeof schema>> = g.__dbContext;

export function database() {
  const db = DatabaseContext.getStore();
  if (!db) throw new Error("DatabaseContext not set");
  return db;
}
