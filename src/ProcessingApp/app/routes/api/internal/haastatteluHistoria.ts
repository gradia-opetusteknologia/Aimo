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

import type { ErrorResponse, HaastatteluHistoriaResponse } from "@ostu/models";
import { getCheckpointer } from "../../../langgraph/checkpointer";
import { getHaastatteluGraph } from "../../../langgraph/graphs/haastattelu";

export async function loader({ request }: { request: Request }) {
  try {
    const headerThreadId = request.headers.get("x-thread-id")?.trim();
    if (!headerThreadId) {
      const errorResponse: ErrorResponse = {
        error: "Missing thread_id. Provide X-Thread-Id header.",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const cp = getCheckpointer();
    const tuple = await cp.getTuple({ configurable: { thread_id: headerThreadId } });
    if (!tuple) {
      const errorResponse: ErrorResponse = {
        error: "Unknown thread_id",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const graph = await getHaastatteluGraph();
    const snapshot = await graph.getState({ configurable: { thread_id: headerThreadId } });
    const keskusteluHistoria = (snapshot as any)?.values?.keskusteluHistoria;

    const response: HaastatteluHistoriaResponse = Array.isArray(keskusteluHistoria)
      ? keskusteluHistoria
      : [];

    return new Response(JSON.stringify(response), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
