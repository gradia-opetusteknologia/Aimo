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

import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("health", "routes/health.tsx"),
  route("api/tutkinnot", "routes/tutkinnot.ts"),
  route("api/aloitaHaastattelu", "routes/aloitaHaastattelu.ts"),
  route("api/aloitaAihe", "routes/aloitaAihe.ts"),
  route("api/kayttajanViesti", "routes/kayttajanViesti.ts"),
  route("api/generoiVastaus", "routes/generoiVastaus.ts"),
  route("api/raportti", "routes/raportti.ts"),
  route("api/tarkistaOpiskelija", "routes/tarkistaOpiskelija.ts"),
  route("api/locales/:lng/:ns", "./routes/locales.ts"),
  route("api/set-locale", "routes/set-locale.ts"),
  route("robots.txt", "routes/robots.txt.ts"),
  route("sitemap.xml", "routes/sitemap.xml.ts"),
  route("favicon.ico", "routes/favicon.ico.ts"),
  route("*", "routes/catch-all.tsx"),
] satisfies RouteConfig;
