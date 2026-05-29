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

import { forceRefreshCheckpointer } from "../langgraph/checkpointer";

export function isDbTokenExpired(error: unknown): boolean {
  const message = String((error as any)?.message || "");
  const code = String((error as any)?.code || "");
  return (
    message.includes("The access token has expired") ||
    message.includes("validate_access_token_internal") ||
    code === "28000" ||
    code === "28P01"
  );
}

export async function retryOnDbTokenExpiry<T>(attempt: () => Promise<T>): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (!isDbTokenExpired(error)) throw error;
    await forceRefreshCheckpointer();
    return await attempt();
  }
}
