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
import { index, rootRoute, route } from "@tanstack/virtual-file-routes";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, isRunnableDevEnvironment, type Plugin, type ViteDevServer } from "vite";
import { CANONICAL_ADMIN_PATH_PREFIX } from "./app/admin/adminPathPrefix";
import { encodeServerFnId } from "./server/serverFnDescriptor";

// Hallintapaneelin reitit paistetaan KIINTEÄÄN kanoniseen polkuun
// (`CANONICAL_ADMIN_PATH_PREFIX`, "hallinta"). TanStackin reittikartta on
// staattinen, joten julkinen, AJONAIKAINEN prefiksi (`AIMO_ADMIN_PATH_PREFIX`)
// ei muuta reittipuuta vaan kytketään tähän kanoniseen polkuun router-rewritella
// (ks. `app/router.tsx`). Kaikki `app/routes/admin/*` käyttävät kovakoodattua
// `createFileRoute("/hallinta/...")`-tunnistetta, jonka täytyy vastata tätä.
const adminPrefix = CANONICAL_ADMIN_PATH_PREFIX;

// Tiedostopolut ovat suhteellisia reittihakemistoon (`app/routes`).
// React Router -tyyliset tiedostonimet (`_layout.tsx`, `index.tsx`, resurssireitit)
// kuvataan tässä eksplisiittisesti TanStackin reittipuuksi, jotta polut säilyvät
// (esim. BFF-reitit `/api/*`) eikä TanStackin tiedostonimikonventioihin tarvitse
// nojata.
const virtualRouteConfig = rootRoute("__root.tsx", [
  index("home.tsx"),
  // Sovelluslogiikka on siirretty TanStack `createServerFn`-funktioihin
  // (`app/api/serverFns/*`) keskitetyn auth-middlewaren taakse. HTTP-reiteiksi
  // jäävät vain ne, joita infra/selain tarvitsee suoralla URL:lla ilman JS:ää.
  route("health", "health.tsx"),
  // Piste on TanStackin polkujäsentimessä segmenttierotin, joten
  // tiedostopäätteet on suojattava `[.]`-merkinnällä. Ilman suojausta reitti
  // paistuisi muotoon `/robots/txt` ja oikea URL valuisi catch-alliin.
  route("favicon[.]ico", "favicon.ico.ts"),
  route("robots[.]txt", "robots.txt.ts"),
  route("sitemap[.]xml", "sitemap.xml.ts"),
  route("logout", "logout.ts"),
  // Julkinen raportointirajapinta. Polku on Easy Authin `excludedPaths`-
  // listalla; pääsynvalvonta on API-avain (varmennus ProcessingAppissa).
  route("api/raportointi/openapi[.]json", "api/raportointi/openapi[.]json.ts"),
  route("api/raportointi/statistiikat/tutkinnot", "api/raportointi/statistiikat.tutkinnot.ts"),
  route("api/raportointi/statistiikat/yhteenvedot", "api/raportointi/statistiikat.yhteenvedot.ts"),
  route(
    "api/raportointi/statistiikat/yhteenveto/$tutkintoId",
    "api/raportointi/statistiikat.yhteenveto.$tutkintoId.ts",
  ),
  route(
    "api/raportointi/statistiikat/haastattelut/$tutkintoId",
    "api/raportointi/statistiikat.haastattelut.$tutkintoId.ts",
  ),
  // Hallintapuu dynaamisen prefiksin alla.
  route(adminPrefix, "admin/_layout.tsx", [
    index("admin/index.tsx"),
    route("tutkinnot", "admin/tutkinnot.tsx"),
    route("asetukset", "admin/asetukset.tsx"),
    route("api-avaimet", "admin/api-avaimet.tsx"),
    route("teema", "admin/teema.tsx"),
    route("llm", "admin/llm.tsx"),
    route("saavutettavuusseloste", "admin/saavutettavuusseloste.tsx"),
    route("gdpr", "admin/gdpr.tsx"),
    route("tilastot", "admin/tilastot.tsx"),
    route("muutoshistoria", "admin/muutoshistoria.tsx"),
  ]),
  // Kaikki muu ohjataan etusivulle (catch-all).
  route("$", "catch-all.tsx"),
]);

// Tunnistaa hallintapaneelin yksinomaiset moduulit (vain hallinta-URL:n alla
// ladattavat), jotta ne voidaan emittoida `assets/admin/`-polkuun ja suojata
// roolipohjaisesti palvelimella (app/server.ts /assets/admin -gate).
const adminRe = /\/app\/(routes|views)\/admin\/|\/app\/locales\/([^/]+\/)?admin\.ts/;
const isOwnApp = (p: string) => p.includes("/app/") && !p.includes("/node_modules/");

function resolveChunkName(chunkInfo: {
  facadeModuleId?: string | null;
  moduleIds?: string[];
}): string {
  const facade = (chunkInfo.facadeModuleId || "").replace(/\\/g, "/");
  const ids = (chunkInfo.moduleIds || []).map((m) => m.replace(/\\/g, "/"));
  const facadeAdmin = adminRe.test(facade);
  const hasAdmin = facadeAdmin || ids.some((p) => adminRe.test(p));
  const hasNonAdminApp =
    (!!facade && isOwnApp(facade) && !facadeAdmin) ||
    ids.some((p) => isOwnApp(p) && !adminRe.test(p));
  return hasAdmin && !hasNonAdminApp ? "assets/admin/[name]-[hash].js" : "assets/[name]-[hash].js";
}

const isTest = process.env.VITEST === "true" || process.env.NODE_ENV === "test";

// Aja palvelimen boot (`app/server.ts`: teema-/saavutettavuusconfig, hallinta-
// prefiksin validointi, cachen lämmitys) ENNEN kuin dev-serveri ottaa pyyntöjä.
// Tuotannossa Bun evaluoi entryn ennen tarjoilua, mutta `vite dev` sitoo portin
// heti ja TanStack Start lataisi entryn vasta ensimmäisellä SSR-pyynnöllä.
// `buildStart` awaitataan `initServer`issä ennen `listen`-kutsua, joten tämä
// palauttaa boot-ennen-tarjoilua -pariteetin.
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

// HUOM: Vite 8:n builder/environments-API ajaa client- ja server-buildit saman
// konfiguraation alla (defineConfigin `isSsrBuild` ei ole luotettava per-ympäristö
// -lippu). Siksi selainpuolen tiedostonimeäminen (hash + `assets/admin`-erottelu)
// ja minifiointi rajataan *vain* client-ympäristöön. Server-ympäristö jää Viten
// SSR-oletuksille, jolloin palvelinentry (`app/server.ts`) emittoituu vakionimellä
// `dist/server/server.js` (ks. package.json `start` ja Dockerfile CMD).
export default defineConfig({
  // Älä pyyhi terminaalia käynnistyessä/uudelleenlatauksessa, jotta boot- ja
  // muut käynnistyslokit jäävät näkyviin ennen "VITE ready" -ilmoitusta.
  clearScreen: false,
  // Kehityspalvelimen (Vite dev) portti. TanStack Start ajaa `app/server.ts`:n
  // Viten dev-serverin middlewarena, joten kuunteleva portti tulee tästä eikä
  // `app/server.ts`:n `port`-viennistä (joka pätee vain tuotannossa). `dev`-skripti
  // lataa `.env`:n `--env-file`-lipulla, joten `PORT` on saatavilla. Oletus 3001.
  server: {
    strictPort: true,
    port: Number(process.env.PORT) || 3001,
  },
  resolve: {
    // Yksi React/Emotion/MUI -kopio SSR:ssä (vältetään duplikaatit ja
    // "invalid hook call" -virheet).
    dedupe: ["react", "react-dom", "@emotion/react", "@emotion/styled", "@mui/material"],
    alias: {
      "~": path.resolve(__dirname, "app"),
      "@ostu/models": path.resolve(__dirname, "../shared/models/dist/index.js"),
      "@ostu/utils": path.resolve(__dirname, "../shared/utils/dist/index.js"),
    },
  },
  ssr: {
    // MUI+Emotion bundlattava palvelinpuolella.
    noExternal: [/@mui\/.*$/, /@emotion\/.*$/],
  },
  environments: {
    client: {
      build: {
        // Selainpuolen minifiointi terserillä (console/debugger-siivous).
        minify: "terser",
        terserOptions: {
          compress: { passes: 2, drop_console: true, drop_debugger: true },
          mangle: true,
        },
        rollupOptions: {
          output: {
            entryFileNames: resolveChunkName,
            chunkFileNames: resolveChunkName,
          },
        },
      },
    },
  },
  plugins: isTest
    ? []
    : [
        // TanStack Start -plugin täytyy olla ennen React-pluginia.
        tanstackStart({
          srcDirectory: "app",
          router: { virtualRouteConfig },
          // Pakota server-funktioiden id myös TUOTANNOSSA samaan
          // `base64url(JSON{file,export})`-muotoon kuin dev-tilassa. Ilman tätä
          // tuotantokäännös käyttää SHA256-heksahashia, jolloin
          // `serverFnBodyLimit` ei tunnista funktiota ja kokoraja putoaa 16 KB:n
          // oletukseen (esim. faviconin/logojen tallennus kaatuu 413:een).
          serverFns: {
            generateFunctionId: ({ filename, functionName }) =>
              encodeServerFnId({ file: `/${filename}`, export: functionName }),
          },
        }),
        viteReact(),
        bootBeforeServe(),
      ],
  // Yksikkötestit ajetaan `bun test` -ajurilla (ks. bunfig.toml ja package.json
  // test:unit). Tämä lohko kuvaa testien sijainnin vitest-yhteensopivasti
  // (editorituki / mahdollinen vitest-ajo); Bunin ajuri tunnistaa `vitest`-importit.
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    globals: false,
    server: {
      deps: {
        // zod 4:n ehdolliset export-kentät hajoavat Vitestin SSR-muunnoksessa
        // Bun-ajossa; inlinetään zod (sama kuin ProcessingApp).
        inline: ["zod"],
      },
    },
  },
});
