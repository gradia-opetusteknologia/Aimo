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

import "dotenv/config";
import { defineConfig } from "@playwright/test";

const port = Number.parseInt(process.env.PORT || "3000", 10);

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  // LLM-testit: pitkä suite-aikakatkaisu
  timeout: 10 * 60 * 1000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 0 : 0,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "on-first-retry",
  },
  webServer: {
    // HUOM: palvelin ei vastaa `/health`-kyselyyn ennen kuin tietokantayhteys
    // on saatu, ja yhteyttä yritetään uudelleen pitkään. Jos PostgreSQL ei ole
    // käynnissä (`docker compose up -d postgres`), ainoa oire on tämän
    // käynnistysodotuksen aikakatkaisu.
    //
    // Ympäristömuuttujat annetaan `env`-kentässä eikä komennon etuliitteenä:
    // Playwright käynnistää komennon alustan omassa shellissä (Windowsilla
    // cmd.exe), joka ei tue POSIX-tyylistä `VAR=arvo komento` -muotoa.
    // LANGGRAPH_CHECKPOINTER_SETUP: taulut ennen testejä.
    command: `bunx --bun vite --port ${port}`,
    env: { NODE_ENV: "development", LANGGRAPH_CHECKPOINTER_SETUP: "true" },
    url: `http://localhost:${port}/health`,
    reuseExistingServer: true,
    // Kylmä käynnistys sisältää Viten riippuvuusoptimoinnin, migraatiot ja
    // checkpointer-taulujen luonnin; lämmin uudelleenkäynnistys on ~15 s.
    timeout: 5 * 60 * 1000,
  },
  projects: [{ name: "api" }],
});
