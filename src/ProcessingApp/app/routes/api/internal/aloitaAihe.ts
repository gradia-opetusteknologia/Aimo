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

import { randomUUID } from "node:crypto";
import type { ErrorResponse, VastaaKysymykseenResponse, Viesti, ViestinTila } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { authorizeThreadAccess } from "../../../auth/serverAuth";
import { getCheckpointer } from "../../../langgraph/checkpointer";
import { getHaastatteluGraph } from "../../../langgraph/graphs/haastattelu";
import type { AgentinTilaState } from "../../../langgraph/schemas/agentinTila";
import { retryOnDbTokenExpiry } from "../../../utils/dbTokenRetry";

export const Route = createFileRoute("/api/internal/aloitaAihe")({
  server: { handlers: { POST: (ctx) => action(ctx) } },
});

async function action({ request }: { request: Request }) {
  try {
    const body: { thread_id?: string } = await request.json().catch(() => ({}));

    const headerThreadId = request.headers.get("x-thread-id")?.trim();
    const thread_id = headerThreadId || body.thread_id;

    if (!thread_id) {
      const errorResponse: ErrorResponse = {
        error: "Missing thread_id. Provide X-Thread-Id header.",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const access = await authorizeThreadAccess(request, thread_id);
    if (!access.ok) return access.response;

    const { tuple, snapshot } = await retryOnDbTokenExpiry(async () => {
      const cp = getCheckpointer();
      const t = await cp.getTuple({ configurable: { thread_id } });
      if (!t) return { tuple: null, snapshot: null };
      const graph = await getHaastatteluGraph();
      const s = await graph.getState({ configurable: { thread_id } });
      return { tuple: t, snapshot: s };
    });

    if (!tuple) {
      const errorResponse: ErrorResponse = {
        error: "Unknown thread_id",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const values: Partial<AgentinTilaState> = snapshot?.values ?? {};
    const aiheet = Array.isArray(values.aiheet) ? values.aiheet : [];
    const history = Array.isArray(values.keskusteluHistoria) ? values.keskusteluHistoria : [];

    let nextIndex = 0;
    if (aiheet.length > 0) {
      nextIndex = aiheet.findIndex((a) => {
        const name = String(a?.nimi ?? "").trim();
        if (!name) return false;
        return !history.some((m) => String(m?.aihe || "").trim() === name);
      });
      if (nextIndex === -1) {
        nextIndex = aiheet.length;
      }
    }

    let update2: AgentinTilaState;
    try {
      update2 = await retryOnDbTokenExpiry(
        async () =>
          await (await getHaastatteluGraph()).invoke(
            {
              entry: "aloitaAihe",
              threadId: thread_id,
              nykyinenAiheIndeksi: nextIndex,
              seuraavaKysymysTyyppi: "new",
              keskustelunTila: "uusi_aihe",
              followUpStreak: 0,
              kysymysKetjuPituus: 0,
              kayttajanKysymysKetjuPituus: 0,
              paatasonKysymyslaskuri: 0,

              viimeisinIntentti: "",
              viimeisinAnalyysi: "",
            },
            { configurable: { thread_id } },
          ),
      );
    } catch (e) {
      logger.error("aloitaAihe.action LLM failed:", (e as Error)?.message);
      const errorResponse: ErrorResponse = { error: "Kielimallin kutsu epäonnistui" };
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const viestit: Viesti[] = [];
    const nowIso = new Date().toISOString();

    const hist = Array.isArray(update2.keskusteluHistoria) ? update2.keskusteluHistoria : [];
    const lastEntry = hist[hist.length - 1];

    const replyAihe = String(lastEntry?.aihe || "");

    const statusStr = String(lastEntry?.status ?? "");
    const status: ViestinTila | undefined = [
      "jatka",
      "uusi_aihe",
      "loppu",
      "virhe",
      "vastaus",
      "lisatieto",
    ].includes(statusStr)
      ? (statusStr as ViestinTila)
      : undefined;

    viestit.push({
      id: randomUUID(),
      date: nowIso,
      role: "assistant",
      aihe: String(replyAihe),
      viesti: String(lastEntry?.viesti ?? ""),
      status,
    });

    const response: VastaaKysymykseenResponse = { viestit };

    return new Response(JSON.stringify(response), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("aloitaAihe.action failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
