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

/// <reference types="vitest/config" />
import path from "node:path";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, isRunnableDevEnvironment, type Plugin, type ViteDevServer } from "vite";

const isTest = process.env.VITEST === "true" || process.env.NODE_ENV === "test";

// Aja palvelimen boot (`app/server.ts` -> `./boot`: env-validointi, migraatiot,
// checkpointer, pg-pool, ePerusteet-cache) ENNEN kuin dev-serveri ottaa pyyntöjä.
// Tuotannossa Bun evaluoi entryn (TLA-boot) ennen tarjoilua, mutta `vite dev`
// sitoo portin heti ja TanStack Start lataisi entryn vasta ensimmäisellä SSR-
// pyynnöllä. `buildStart` awaitataan `initServer`issä ennen `listen`-kutsua,
// joten tämä palauttaa boot-ennen-tarjoilua -pariteetin. Boot on idempotentti
// (globalThis-vartija), joten kahdesti lataus ei aja migraatioita uudelleen.
function bootBeforeServe(): Plugin {
  let dev: ViteDevServer | undefined;
  let started = false;
  return {
    name: "ostu:boot-before-serve",
    apply: "serve",
    enforce: "post",
    configureServer(server) {
      dev = server;
    },
    async buildStart() {
      if (!dev || started) return;
      started = true;
      const ssr = dev.environments.ssr;
      if (!isRunnableDevEnvironment(ssr)) return;
      try {
        await ssr.runner.import("/app/server.ts");
      } catch (err) {
        dev.config.logger.error("Palvelimen boot epäonnistui käynnistyksessä, suljetaan.");
        // eslint-disable-next-line no-console
        console.error(err);
        process.exit(1);
      }
    },
  };
}

export default defineConfig(() => ({
  // Älä pyyhi terminaalia käynnistyessä/uudelleenlatauksessa, jotta boot- ja
  // muut käynnistyslokit jäävät näkyviin ennen "VITE ready" -ilmoitusta.
  clearScreen: false,
  // Kehityspalvelimen (Vite dev) portti. TanStack Start ajaa `app/server.ts`:n
  // Viten dev-serverin middlewarena, joten kuunteleva portti tulee tästä eikä
  // `app/server.ts`:n `port`-viennistä (joka pätee vain tuotannossa). `dev`-skripti
  // lataa `.env`:n `--env-file`-lipulla, joten `PORT` on saatavilla. Oletus 3002.
  server: {
    strictPort: true,
    port: Number(process.env.PORT) || 3002,
  },
  resolve: {
    alias: {
      // Sovelluksen sisäinen `~`-alias (RR:n tsconfig-paths korvataan tällä).
      "~": path.resolve(__dirname, "app"),
      // rakennetut file:-paketit (suhteellinen polku repoon)
      "@ostu/models": path.resolve(__dirname, "../shared/models/dist/index.js"),
      "@ostu/utils": path.resolve(__dirname, "../shared/utils/dist/index.js"),
    },
  },
  plugins: isTest
    ? []
    : [
        // TanStack Start -plugin täytyy olla ennen React-pluginia.
        tanstackStart({ srcDirectory: "app" }),
        viteReact(),
        bootBeforeServe(),
      ],
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    globals: false,
    server: {
      deps: {
        // zod 4 julkaisee ehdolliset export-kentät, joiden nimettyjen vientien
        // (z) interop hajoaa Vitestin SSR-muunnoksessa Bun-ajossa. Inlinetään
        // zod, jotta Vite muuntaa sen suoraan ja `import { z }` toimii.
        inline: ["zod"],
      },
    },
  },
}));
