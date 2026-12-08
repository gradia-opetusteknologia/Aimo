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
import { createFileRoute } from "@tanstack/react-router";
import { anonAccessAllowed } from "~/auth/anonAccess";

/**
 * Uloskirjautumisreitti. Ohjaa konfiguroituun
 * uloskirjautumis-URL:iin (`AIMO_LOGOUT_URL`, oletus Azure Easy Authin
 * `/.auth/logout`). Anonyymissa testikäytössä Easy Auth on kytketty pois, joten
 * `/.auth/logout`-osoitetta ei ole; ohjaa silloin etusivulle.
 */
function resolveLogoutUrl(): string {
  const configured = process.env.AIMO_LOGOUT_URL?.trim();
  if (configured) return configured;
  if (anonAccessAllowed()) return "/";
  return "/.auth/logout";
}

function redirectResponse(): Response {
  const target = resolveLogoutUrl();
  logger.info("logout: redirecting", { target });
  return new Response(null, { status: 302, headers: { Location: target } });
}

export const Route = createFileRoute("/logout")({
  server: {
    handlers: {
      GET: () => redirectResponse(),
      POST: () => redirectResponse(),
    },
  },
});
