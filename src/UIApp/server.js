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

import compression from "compression";
import express from "express";
import rateLimit from "express-rate-limit";
import hpp from "hpp";
import morgan from "morgan";

const BUILD_PATH = "./build/server/index.js";
const DEVELOPMENT = process.env.NODE_ENV === "development";
const PORT = Number.parseInt(process.env.PORT || "3000");
const HOST = process.env.HOST || "localhost";

const app = express();

app.use(compression());
app.disable("x-powered-by");

app.set("trust proxy", 1);

if (!DEVELOPMENT) {
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: "Too many requests, please try again later.",
  });
  app.use(limiter);
}

const MAX_BODY_BYTES = 16 * 1024;
app.use((req, res, next) => {
  if (req.url.length > 2048) return res.status(414).end();
  if (JSON.stringify(req.headers).length > 16 * 1024) return res.status(400).end();
  const cl = parseInt(req.headers["content-length"] || "0", 10);
  if (cl > MAX_BODY_BYTES) {
    return res.status(413).json({ error: "Payload too large" });
  }
  next();
});

app.use(hpp());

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

if (DEVELOPMENT) {
  logger.info("Starting development server");
  const viteDevServer = await import("vite").then((vite) =>
    vite.createServer({
      server: {
        middlewareMode: true,
        hmr: {
          port: 24678,
          overlay: true,
        },
      },
    }),
  );

  try {
    const configModule = await viteDevServer.ssrLoadModule("./server/app.ts");
    configModule.validateRuntimeConfigs();
  } catch (err) {
    logger.error(`VIRHE: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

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

  app.use(
    "/assets",
    express.static("build/client/assets", {
      immutable: true,
      maxAge: "2h",
      setHeaders: (res, _path) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      },
    }),
  );
  app.use(
    morgan("combined", {
      skip: (req, res) => req.path === "/health" && res.statusCode < 400,
    }),
  );
  app.use(
    express.static("build/client", {
      maxAge: "2h",
      setHeaders: (res, _path) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      },
    }),
  );
  const buildModule = await import(BUILD_PATH);
  try {
    buildModule.validateRuntimeConfigs();
  } catch (err) {
    logger.error(`VIRHE: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
  app.use(buildModule.app);
}

const server = app.listen(PORT, HOST, () => {
  logger.info(`Server is running on \x1b[36mhttp://${HOST}:${PORT}\x1b[0m`);
});

server.headersTimeout = 12_000;
server.requestTimeout = 200_000;
server.keepAliveTimeout = 7_000;
server.maxRequestsPerSocket = 100;
