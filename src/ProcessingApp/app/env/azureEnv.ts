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

/** Onko suoritusympäristö Azure Container Apps. */
export function isOnContainerApps(): boolean {
  return (
    typeof process.env.CONTAINER_APP_NAME === "string" && process.env.CONTAINER_APP_NAME.length > 0
  );
}

export function getMissingEnvVars(names: readonly string[]): string[] {
  return names.filter((name) => !process.env[name]?.trim());
}

/** Key Vault -secretRefit Azure Container Apps -ympäristössä (fail-closed). */
export const AZURE_REQUIRED_ENV_VARS = [
  "INTERNAL_AUTH_SECRET",
  "LLM_KEY_ENC_KEY",
  "AIMO_API_KEY_PEPPER",
] as const;

/** Kaataa prosessin, jos Azure-ympäristössä pakolliset muuttujat puuttuvat. */
export function assertAzureContainerAppEnv(): void {
  if (!isOnContainerApps()) return;

  const missing = getMissingEnvVars(AZURE_REQUIRED_ENV_VARS);
  if (missing.length > 0) {
    logger.error(
      `ERROR: Missing or empty required Azure Container Apps environment variables: ${missing.join(", ")}`,
    );
    process.exit(1);
  }
}
