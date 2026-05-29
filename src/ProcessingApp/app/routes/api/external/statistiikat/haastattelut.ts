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
import { haeTutkinnot } from "../../../../services/tutkinnotQueryService";

export async function loader({ params }: { params: { tutkintoId: string } }) {
  try {
    const tutkintoId = parseInt(params.tutkintoId, 10);
    if (!Number.isFinite(tutkintoId)) {
      return new Response(JSON.stringify({ error: "Invalid tutkintoId" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const result = await haeTutkinnot(tutkintoId);

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    const msg = (error as Error)?.message || "";
    if (msg.includes("ei löytynyt")) {
      return new Response(JSON.stringify({ error: msg }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    logger.error("tutkinnot (external) loader failed:", msg, error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
