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
import { createMiddleware, createStart } from "@tanstack/react-start";
import type { AppDatabase } from "./boot";
import { DatabaseContext } from "./database/context";

// Huom: palvelimen boot (migraatiot, cache, pg-pool) laukaistaan
// `app/server.ts`-entryssä heti latautuessa, joten sitä ei tehdä täällä.

/**
 * ALS: aseta pyyntökohtainen drizzle-instanssi `DatabaseContext`iin, jotta
 * `database()` toimii kaikissa reitti- ja SSR-käsittelijöissä (dev ja prod).
 */
const databaseMiddleware = createMiddleware().server(({ next }) => {
  const db = (globalThis as { __appDb?: AppDatabase }).__appDb;
  if (!db) return next();
  return DatabaseContext.run(db, () => next());
});

/** Kevyt pyyntölogitus (ohitetaan /health), dev-pariteetin vuoksi. */
const loggingMiddleware = createMiddleware().server(async ({ next, request }) => {
  const { pathname } = new URL(request.url);
  if (pathname !== "/health") {
    logger.info(`${request.method} ${pathname}`);
  }
  return next();
});

export const startInstance = createStart(() => ({
  requestMiddleware: [databaseMiddleware, loggingMiddleware],
}));
