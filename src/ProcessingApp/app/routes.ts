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
  route("api/internal/openapi.json", "routes/api/internal/openapi.json.ts"),
  route("api/internal/aloitaHaastattelu", "routes/api/internal/aloitaHaastattelu.ts"),
  route("api/internal/aloitaAihe", "routes/api/internal/aloitaAihe.ts"),
  route("api/internal/kayttajanViesti", "routes/api/internal/kayttajanViesti.ts"),
  route("api/internal/haastatteluHistoria", "routes/api/internal/haastatteluHistoria.ts"),
  route("api/internal/raportti", "routes/api/internal/raportti.ts"),
  route("api/internal/generoiVastaus", "routes/api/internal/generoiVastaus.ts"),
  route("api/internal/tarkistaOpiskelija", "routes/api/internal/tarkistaOpiskelija.ts"),
  route("api/internal/tallennaRaporttiPdf", "routes/api/internal/tallennaRaporttiPdf.ts"),
  route("api/internal/tutkinnot/:kieli", "routes/api/internal/tutkinnot.ts"),
  route("api/internal/docs", "routes/api/internal/docs/index.tsx"),
  route("api/external/openapi.json", "routes/api/external/openapi.json.ts"),
  route("api/external/statistiikat/tutkinnot", "routes/api/external/statistiikat/tutkinnot.ts"),
  route(
    "api/external/statistiikat/yhteenveto/:tutkintoId",
    "routes/api/external/statistiikat/yhteenveto.ts",
  ),
  route(
    "api/external/statistiikat/haastattelut/:tutkintoId",
    "routes/api/external/statistiikat/haastattelut.ts",
  ),
  route("api/external/docs", "routes/api/external/docs/index.tsx"),

  route("favicon.ico", "routes/favicon.ico.ts"),

  route("*", "routes/catch-all.tsx"),
] satisfies RouteConfig;
