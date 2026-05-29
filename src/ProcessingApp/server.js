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

logger.info("Initializing server...");

import { AsyncLocalStorage } from "node:async_hooks";
import compression from "compression";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";
import rateLimit from "express-rate-limit";
import hpp from "hpp";
import morgan from "morgan";
import pg from "pg";
import { runDatabaseCleanup, scheduleDatabaseCleanup } from "./server/cleanup-database.js";
import { ensureCheckpointerSchemaSetup } from "./server/ensure-checkpointer-schema.js";
import { initializeTutkinnotAndCache } from "./server/fetchEperusteetCache.js";
import { createMigrationPool, endAppPgPool, getAppPgPool } from "./server/pg-pool.js";
import { runMigrations } from "./server/run-migrations.js";

const BUILD_PATH = "./build/server/index.js";
const DEVELOPMENT = process.env.NODE_ENV === "development";
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const HOST = process.env.HOST || "localhost";
const DB_CONNECT_RETRIES = process.env.DB_CONNECT_RETRIES
  ? parseInt(process.env.DB_CONNECT_RETRIES, 10)
  : 3;

const g = globalThis;
if (!g.__dbContext) {
  g.__dbContext = new AsyncLocalStorage();
}
const DatabaseContext = g.__dbContext;

/** @type {pg.Pool} */
let pgPool;
const dbRef = { current: undefined };

async function connectToDatabase() {
  const isInfinite = DB_CONNECT_RETRIES === 0;
  let attempts = 0;

  while (true) {
    attempts++;
    try {
      logger.info(`Attempting DB APP connect (Attempt ${attempts})...`);
      await pgPool.query("SELECT 1");
      logger.info("Database connection established successfully.");
      return;
    } catch (error) {
      const maxAttempts = isInfinite ? "infinity" : DB_CONNECT_RETRIES;
      logger.error(`Database connection failed on attempt ${attempts}/${maxAttempts}.`);
      if (!isInfinite && attempts >= DB_CONNECT_RETRIES) {
        logger.error("Could not connect to the database. Exiting.");
        throw error;
      }
      const delay = 5000;
      logger.info(`Retrying in ${delay / 1000} seconds...`);
      await new Promise((res) => setTimeout(res, delay));
    }
  }
}

async function main() {
  const requiredEnvVars = [
    "OPENAI_API_KEY",
    "OPENAI_ENDPOINT",
    "OPENAI_CHAT_MODEL",
    "OPENAI_THINK_MODEL",
    "PGHOST",
    "PGPORT",
    "PGDATABASE",
    "EPERUSTEET_API_URL",
    "EPERUSTEET_TOTSU_API_URL",
  ];

  const missingEnvVars = requiredEnvVars.filter(
    (v) => !process.env[v] || process.env[v].trim() === "",
  );

  if (missingEnvVars.length > 0) {
    logger.error(
      `ERROR: Missing or empty required environment variables: ${missingEnvVars.join(", ")}`,
    );
    process.exit(1);
  }

  {
    const raw = process.env.LLM_TIMEOUT_MULTIPLIER;
    if (raw !== undefined && raw.trim() !== "") {
      const val = Number(raw);
      if (!Number.isFinite(val) || val < 0.7 || val > 3.0) {
        logger.error(
          `ERROR: LLM_TIMEOUT_MULTIPLIER must be a number between 0.7 and 3.0 (got "${raw}")`,
        );
        process.exit(1);
      }
      logger.info(`LLM_TIMEOUT_MULTIPLIER = ${val}`);
    }
  }

  await initializeTutkinnotAndCache(process.env.NODE_ENV === "development");

  const migPool = await createMigrationPool();
  try {
    await runMigrations(migPool);
    await ensureCheckpointerSchemaSetup(migPool);
  } catch (e) {
    logger.error("Database migrations or checkpointer setup failed:", e);
    throw e;
  } finally {
    try {
      await migPool.end();
    } catch {}
  }

  pgPool = getAppPgPool();

  g.__appPgPool = pgPool;
  await connectToDatabase();

  const app = express();

  app.set("trust proxy", 1);

  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const accept = req.headers["accept"] || "";
    if (typeof accept === "string" && accept.includes("text/html")) {
      res.setHeader("Cache-Control", "no-store");
    }
    const isDev = process.env.NODE_ENV === "development";
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    );
    if (!isDev) {
      res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
      res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    }
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    if (!isDev && (req.secure || req.headers["x-forwarded-proto"] === "https")) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  if (process.env.NODE_ENV !== "development") {
    const limiter = rateLimit({
      windowMs: 60_000,
      limit: 30,
      standardHeaders: true,
      legacyHeaders: false,
      message: "Too many requests, please try again later.",
    });
    app.use(limiter);
  }

  const MAX_BODY_BYTES = 16 * 1024;
  const MAX_PDF_BODY_BYTES = 256 * 1024;
  app.use((req, res, next) => {
    if (req.url.length > 2048) return res.status(414).end();
    if (JSON.stringify(req.headers).length > 16 * 1024) return res.status(400).end();
    const cl = parseInt(req.headers["content-length"] || "0", 10);
    const limit = req.url.includes("/api/internal/tallennaRaporttiPdf")
      ? MAX_PDF_BODY_BYTES
      : MAX_BODY_BYTES;
    if (cl > limit) {
      return res.status(413).json({ error: "Payload too large" });
    }
    next();
  });

  app.use(hpp());

  if (DEVELOPMENT) {
    logger.info("Starting development server");
    const vite = await import("vite");
    const viteDevServer = await vite.createServer({
      server: { middlewareMode: true, hmr: { port: 24679, overlay: true } },
    });

    const schemaMod = await viteDevServer.ssrLoadModule("./app/database/schema.ts");
    const schema = schemaMod;
    dbRef.current = drizzle(pgPool, { schema });

    app.use((_, __, next) => DatabaseContext.run(dbRef.current, next));
    app.use(viteDevServer.middlewares);
    app.use(async (req, res, next) => {
      try {
        const source = await viteDevServer.ssrLoadModule("./server/app.ts");
        return await source.app(req, res, next);
      } catch (error) {
        if (typeof error === "object" && error instanceof Error) {
          viteDevServer.ssrFixStacktrace(error);
        }
        next(error);
      }
    });
  } else {
    logger.info("Starting production server");
    if (process.env.BUILD_TIMESTAMP) {
      logger.info(`Image build timestamp: ${process.env.BUILD_TIMESTAMP}`);
    }
    dbRef.current = drizzle(pgPool);

    app.use((_, __, next) => DatabaseContext.run(dbRef.current, next));
    app.use(compression());
    app.use("/assets", express.static("build/client/assets", { immutable: true, maxAge: "1y" }));
    app.use(
      morgan("combined", {
        skip: (req, res) => req.path === "/health" && res.statusCode < 400,
      }),
    );
    app.use(express.static("build/client", { maxAge: "1h" }));

    const { app: builtApp } = await import(BUILD_PATH);
    app.use(builtApp);
  }

  const server = app.listen(PORT, HOST, () => {
    logger.info(`Server is running on \x1b[36mhttp://${HOST}:${PORT}\x1b[0m`);
  });

  server.headersTimeout = 12_000;
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 7_000;
  server.maxRequestsPerSocket = 100;

  // Schedule daily database cleanup (checkpointer, interviews, statistics)
  try {
    scheduleDatabaseCleanup(pgPool);
  } catch (e) {
    logger.error("Failed to schedule database cleanup:", e);
  }

  const shutdown = async (signal) => {
    logger.info(`\nReceived ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      try {
        await endAppPgPool();
      } catch (e) {}
      process.exit(0);
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.error("Fatal startup error:", err);
  process.exit(1);
});
