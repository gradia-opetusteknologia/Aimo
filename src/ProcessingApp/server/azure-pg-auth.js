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

import { ManagedIdentityCredential } from "@azure/identity";
import { logger } from "@ostu/utils";

const AZURE_PG_SCOPE = "https://ossrdbms-aad.database.windows.net/.default";
const DEFAULT_TOKEN_TIMEOUT_MS = process.env.AZURE_TOKEN_TIMEOUT_MS
  ? Math.max(1_000, Number.parseInt(process.env.AZURE_TOKEN_TIMEOUT_MS, 10))
  : 10_000;
const TOKEN_SKEW_MS = process.env.DB_TOKEN_REFRESH_SKEW_MS
  ? Math.max(10_000, Number.parseInt(process.env.DB_TOKEN_REFRESH_SKEW_MS, 10))
  : 300_000;

/** @type {{ token: string; exp: number } | null} */
let cached = null;

function isSupportedProtocol(protocol) {
  return protocol === "postgres:" || protocol === "postgresql:";
}

function pickManagedIdentityCredential() {
  const clientId = process.env.AZURE_UAMI_CLIENT_ID;
  const resourceId = process.env.AZURE_UAMI_RESOURCE_ID;
  if (clientId) return new ManagedIdentityCredential({ clientId });
  if (resourceId) return new ManagedIdentityCredential({ resourceId });
  return new ManagedIdentityCredential();
}

export function invalidatePgTokenCache() {
  cached = null;
}

async function getPgAccessToken() {
  if (cached && Date.now() < cached.exp - TOKEN_SKEW_MS) {
    return { token: cached.token, expiresOnTimestamp: cached.exp };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TOKEN_TIMEOUT_MS);
  try {
    const credential = pickManagedIdentityCredential();
    const t = await credential.getToken(AZURE_PG_SCOPE, { abortSignal: controller.signal });
    if (!t || !t.token) throw new Error("Failed to acquire Entra token for Azure PostgreSQL");
    cached = { token: t.token, exp: t.expiresOnTimestamp ?? Date.now() + 55 * 60_000 };
    try {
      const ttlSec = Math.max(0, Math.round((cached.exp - Date.now()) / 1000));
      logger.info(
        `[AzurePG] Acquired new access token; expiresAt=${new Date(cached.exp).toISOString()} (in ${ttlSec}s)`,
      );
    } catch {}
    return { token: cached.token, expiresOnTimestamp: cached.exp };
  } finally {
    clearTimeout(timeout);
  }
}

export async function acquireAzurePgAccessToken() {
  return await getPgAccessToken();
}

/**
 * Build structured connection config. Avoids returning a string with token embedded.
 * @param {string} connectionString
 * @returns {Promise<{
 *   url?: string,
 *   host?: string,
 *   port?: number,
 *   database?: string,
 *   user?: string,
 *   password?: string,
 *   ssl?: 'require' | 'allow' | 'prefer' | 'verify-full' | boolean | object,
 *   expiresOnTimestamp?: number,
 * }>} */
export async function buildPgConnectionConfig(connectionString) {
  const u = new URL(connectionString);
  if (!isSupportedProtocol(u.protocol)) {
    throw new Error(`Unsupported DB protocol: ${u.protocol}`);
  }

  const hasPassword = Boolean(u.password && u.password.length > 0);
  if (hasPassword) {
    return { url: u.toString() };
  }

  const { token, expiresOnTimestamp } = await getPgAccessToken();

  return {
    host: u.hostname || undefined,
    port: u.port ? Number.parseInt(u.port, 10) : undefined,
    database: (u.pathname || "").replace(/^\//, "") || undefined,
    user: decodeURIComponent(u.username || ""),
    password: token,
    ssl: { rejectUnauthorized: true },
    expiresOnTimestamp,
  };
}

/**
 * Build a PostgreSQL connection string with Azure AD access token as password when needed.
 * Use only when the driver requires a URL (e.g., pg). Avoid logging this string.
 * @param {string} connectionString
 * @returns {Promise<{ url: string, expiresOnTimestamp?: number }>}
 */
export async function buildDatabaseUrlWithAzureTokenIfNeeded(connectionString) {
  const u = new URL(connectionString);
  if (!isSupportedProtocol(u.protocol)) {
    throw new Error(`Unsupported DB protocol: ${u.protocol}`);
  }

  const hasPassword = Boolean(u.password && u.password.length > 0);
  if (hasPassword) {
    return { url: u.toString() };
  }

  const { token, expiresOnTimestamp } = await getPgAccessToken();

  const params = u.searchParams;
  if (!params.get("sslmode")) params.set("sslmode", "require");

  u.password = token;

  return { url: u.toString(), expiresOnTimestamp };
}
