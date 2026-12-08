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

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { glob } from "glob";

console.log("Building shared models...");

execSync("tsc -p .", { stdio: "inherit" });

console.log("Fixing import extensions...");

const jsFiles = glob.sync("dist/**/*.js");

jsFiles.forEach((file) => {
  let content = readFileSync(file, "utf8");

  content = content.replace(/from ['"](\.[^'"]*)['"]/g, (match, importPath) => {
    if (importPath.endsWith(".js")) {
      return match;
    }
    return `from '${importPath}.js'`;
  });

  writeFileSync(file, content);
});

console.log("Build completed successfully!");
