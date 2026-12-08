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

import type { ErrorResponse, TutkinnotResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { EperusteetService } from "../../../services/eperusteetService";

export const Route = createFileRoute("/api/internal/tutkinnot")({
  server: { handlers: { GET: () => loader() } },
});

/**
 * Listaa kaikki opiskelijalle valittavissa olevat tutkinnot yhdellä haulla.
 *
 * Vastaus on kielriippumaton: nimet ja tutkintonimikkeet palautetaan
 * `LocalizedString`-muodossa (kaikki kielet kerralla), ja UI-kieli
 * resolvoidaan vasta kutsujapäässä `resolveLocalizedString`-apurilla. Tämän
 * vuoksi reitti ei tarvitse kieliparametria.
 */
async function loader() {
  try {
    const data = await EperusteetService.getAllTutkinnotLocalized();
    const response: TutkinnotResponse = data;
    return new Response(JSON.stringify(response), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("tutkinnot.loader failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Tietojen lukeminen epäonnistui",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
