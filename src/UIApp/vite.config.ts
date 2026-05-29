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

import { reactRouter } from "@react-router/dev/vite";
import path from "path";
import { defineConfig } from "vite";
import devtoolsJson from "vite-plugin-devtools-json";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ isSsrBuild }) => ({
  build: {
    // SSR: sisääntulo server/app.ts
    rollupOptions: isSsrBuild
      ? {
          input: "./server/app.ts",
        }
      : undefined,
  },
  resolve: {
    // yksi React/Emotion -kopio SSR:ssä
    dedupe: ["react", "react-dom", "@emotion/react", "@emotion/styled"],
    alias: {
      // rakennetut file:-paketit
      "@ostu/models": path.resolve(__dirname, "../shared/models/dist/index.js"),
      "@ostu/utils": path.resolve(__dirname, "../shared/utils/dist/index.js"),
    },
  },
  ssr: {
    // MUI+Emotion bundlattava Node-puolella
    noExternal: [/@mui\/.*$/, /@emotion\/.*$/],
  },
  plugins: [reactRouter(), tsconfigPaths(), devtoolsJson()],
}));
