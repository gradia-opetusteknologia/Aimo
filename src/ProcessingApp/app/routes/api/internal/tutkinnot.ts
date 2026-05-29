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

import { type ErrorResponse, Kieli, type TutkinnotResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import { EperusteetService, type Lang } from "../../../services/eperusteetService";

export async function loader({ params }: { params: { kieli?: string } }) {
  try {
    const langParam = (params.kieli || "").toLowerCase();

    const validationResult = Kieli.safeParse(langParam);
    if (!validationResult.success) {
      const errorResponse: ErrorResponse = {
        error: "Kieli ei ole tuettu",
        available: ["fi", "sv", "en"],
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const lang = validationResult.data as Lang;

    try {
      const data = await EperusteetService.getAllTutkinnot(lang);

      const response: TutkinnotResponse = data;

      return new Response(JSON.stringify(response), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      if (err && err.code === "MISSING_LOCALE") {
        const errorResponse: ErrorResponse = {
          error: err.message,
          field: err.field,
          lang: err.lang,
          available: err.available,
        };
        return new Response(JSON.stringify(errorResponse), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      const errorResponse: ErrorResponse = {
        error: "Tietojen lukeminen epäonnistui",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  } catch (error) {
    logger.error("tutkinnot.loader failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
