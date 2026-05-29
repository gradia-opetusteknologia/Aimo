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

import { randomBytes } from "node:crypto";
import { createRequestHandler } from "@react-router/express";
import express from "express";
import { RouterContextProvider } from "react-router";
import {
  accessibilityStatementContext,
  cspNonceContext,
  ostuBotThemeConfigContext,
} from "~/context";
import {
  loadAccessibilityStatement,
  logAccessibilityStatementStatus,
} from "./saavutettavuusseloste";
import { loadOstuBotThemeConfig, logThemeStatus } from "./themeConfig";

export const app = express();
export { loadAccessibilityStatement } from "./saavutettavuusseloste";
export { hasThemeOverrides, loadOstuBotThemeConfig } from "./themeConfig";

/**
 * Lataa ja validoi kaikki ajonaikaiset config-tiedostot ja lokita niiden tila.
 * Heittää virheen jos jokin konfiguraatio on virheellinen.
 */
export function validateRuntimeConfigs(): void {
  logThemeStatus();
  logAccessibilityStatementStatus();
}

// Remove Express fingerprinting header
app.disable("x-powered-by");
app.use((req, res, next) => {
  if (req.method !== "POST" && req.method !== "PUT" && req.method !== "PATCH") {
    return next();
  }
  const pathValue = req.path || req.url || "";
  const defaultLimit = 1 * 1024;
  const routeLimits: Array<{
    test: RegExp;
    limit: number;
  }> = [
    { test: /^\/api\/kayttajanViesti$/, limit: 5 * 1024 },
    { test: /^\/api\/generoiVastaus$/, limit: 1 * 1024 },
    { test: /^\/api\/raportti$/, limit: 1 * 1024 },
    { test: /^\/api\/set-locale$/, limit: 1 * 1024 },
    { test: /^\/api\/aloitaHaastattelu$/, limit: 5 * 1024 },
    { test: /^\/api\/aloitaAihe$/, limit: 2 * 1024 },
    { test: /^\/api\/tarkistaOpiskelija$/, limit: 5 * 1024 },
  ];
  const match = routeLimits.find((r) => r.test.test(pathValue));
  const limit = match ? match.limit : defaultLimit;
  const cl = req.headers["content-length"];
  if (!cl) {
    return next();
  }
  const contentLength = Number.parseInt(Array.isArray(cl) ? cl[0] : cl, 10);
  if (Number.isFinite(contentLength) && contentLength > limit) {
    res.status(413);
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Connection", "close");
    return res.end(
      JSON.stringify({ error: "Payload too large", limitBytes: limit, contentLength }),
    );
  }
  return next();
});
app.use((_req, res, next) => {
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );
  if (process.env.NODE_ENV !== "development") {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  }
  next();
});
app.use(
  createRequestHandler({
    build: () => import("virtual:react-router/server-build"),
    getLoadContext(req, res) {
      const ctx = new RouterContextProvider();
      const nonce = randomBytes(16).toString("base64");
      ctx.set(cspNonceContext, nonce);
      const themeConfig = loadOstuBotThemeConfig();
      if (themeConfig) {
        ctx.set(ostuBotThemeConfigContext, themeConfig);
      }
      const accessibilityStatement = loadAccessibilityStatement();
      if (accessibilityStatement) {
        ctx.set(accessibilityStatementContext, accessibilityStatement);
      }
      return ctx;
    },
  }),
);
