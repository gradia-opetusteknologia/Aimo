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

import { type ErrorResponse, RaporttiRequest, type RaporttiResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import { getCheckpointer } from "../../../langgraph/checkpointer";
import { getHaastatteluGraph } from "../../../langgraph/graphs/haastattelu";
import { EperusteetService, type Lang } from "../../../services/eperusteetService";

export async function action({ request }: { request: Request }) {
  try {
    const body = await request.json().catch(() => ({}) as any);
    const headerThread = request.headers.get("x-thread-id")?.trim();
    const thread_id = body.thread_id || headerThread;

    if (!thread_id) {
      const errorResponse: ErrorResponse = {
        error: "Missing thread_id. Provide in JSON body or X-Thread-Id header.",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const validationResult = RaporttiRequest.safeParse({
      thread_id,
    });

    if (!validationResult.success) {
      const errorResponse: ErrorResponse = {
        error: "Invalid request data",
        field: validationResult.error.issues[0]?.path.join("."),
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const graph = await getHaastatteluGraph();
    const cp = getCheckpointer();
    const tuple = await cp.getTuple({ configurable: { thread_id } });
    if (!tuple) {
      const errorResponse: ErrorResponse = {
        error: "Unknown thread_id",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const config = { configurable: { thread_id } };

    let state: any;
    try {
      logger.debug("raportti.action invoking graph with entry: raportti");
      state = await graph.invoke({ entry: "raportti", threadId: thread_id } as any, config);
    } catch (e) {
      const msg = String((e as Error)?.message || "");
      if (msg.includes("keskusteluhistoria is empty")) {
        return new Response(JSON.stringify({ error: msg } satisfies ErrorResponse), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      logger.error("raportti.action LLM failed:", (e as Error)?.message);
      const errorResponse: ErrorResponse = { error: "Kielimallin kutsu epäonnistui" };
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const current = (state as any)?.raportti ?? null;

    const tutkintoId = String((state as any)?.tutkintoId ?? "");
    const tutkinnonNimi = String((state as any)?.tutkinnonNimi ?? "");
    const rawLang = (state as any)?.kieli;
    const kieli: Lang = rawLang === "sv" || rawLang === "en" ? rawLang : "fi";

    const normalizeScope = (v: any): number => {
      if (typeof v === "number" && Number.isFinite(v)) return v;
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };
    const normalizeUnit = (v: any): string => {
      const raw = String(v ?? "")
        .trim()
        .toUpperCase();
      if (raw === "OSAAMISPISTE") return "osp";
      if (!raw) return "osp";
      return raw.toLowerCase();
    };

    let laajuus = 0;
    let laajuusYksikko = "osp";
    let tutkintoNimike = "";
    try {
      if (tutkintoId) {
        const details = await EperusteetService.getTutkintoDetails(tutkintoId, kieli);
        laajuus = normalizeScope(details?.laajuus);
        laajuusYksikko = normalizeUnit(details?.laajuusYksikko);
        const nimikkeet: any[] = Array.isArray(details?.tutkintonimikkeet)
          ? details.tutkintonimikkeet
          : [];
        if (nimikkeet.length > 0 && typeof nimikkeet[0]?.nimi === "string") {
          tutkintoNimike = String(nimikkeet[0].nimi).trim();
        }
      }
    } catch (e) {
      logger.warn("raportti.action: tutkinnon metatietojen ratkaisu epäonnistui", (e as Error)?.message);
    }

    if (!tutkintoNimike) {
      tutkintoNimike = tutkinnonNimi;
    }
    laajuusYksikko = normalizeUnit(laajuusYksikko);

    const tutkinto = {
      id: tutkintoId,
      nimi: tutkinnonNimi,
      laajuus,
      laajuusYksikko,
      tutkintoNimike,
    };
    const response: RaporttiResponse = {
      tutkinto,
      raportti: current,
    } as any;

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("raportti.action failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
