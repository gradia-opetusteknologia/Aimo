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

import path from "node:path";
import { logger } from "@ostu/utils";
import { Font } from "@react-pdf/renderer";

let registered = false;
export function registerPdfFonts() {
  if (registered) return;
  if (typeof window !== "undefined") {
    registered = true;
    return;
  }
  const isDev = process.env.NODE_ENV !== "production";
  const fontsDir = isDev ? path.join(process.cwd(), "public", "fonts") : "/app/fonts";
  const regularFontPath = path.join(fontsDir, "Roboto-Regular.ttf");
  const boldFontPath = path.join(fontsDir, "Roboto-SemiBold.ttf");
  logger.debug(
    `Registering Roboto fonts from: regular=${regularFontPath}, bold=${boldFontPath} (${isDev ? "dev" : "prod"})`,
  );
  Font.registerHyphenationCallback((word: string) => [word]);
  try {
    Font.register({
      family: "Roboto",
      fonts: [
        {
          src: regularFontPath,
          fontWeight: "normal",
        },
        {
          src: boldFontPath,
          fontWeight: "bold",
        },
      ],
    });
    registered = true;
    logger.debug("Roboto font registered successfully");
  } catch (e) {
    logger.error("Font registration failed:", e);
    registered = true;
  }
}
