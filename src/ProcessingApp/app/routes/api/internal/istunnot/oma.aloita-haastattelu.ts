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
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { initCheckpointer } from "../../../../langgraph/checkpointer";
import { aloitaHaastatteluIstunto, getIstunto } from "../../../../services/istunnotService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/**
 * `POST /api/internal/istunnot/oma/aloita-haastattelu` → siirtää keskeneräisen
 * istunnon haastatteluvaiheeseen ja lukitsee esitietolomakkeen.
 *
 * Pääsääntöisesti haastattelun aloitus (LangGraph-säikeen luonti) tapahtuu
 * `aloitaHaastattelu`-reitillä, joka kutsuu samaa palvelua ja sitoo säikeen
 * istuntoon samalla kertaa. Tämä reitti varaa säikeen tunnisteen istunnolle
 * ennen säikeen luontia; jo olemassa olevaa säiettä se ei sido (409).
 */
export const Route = createFileRoute("/api/internal/istunnot/oma/aloita-haastattelu")({
  server: { handlers: { POST: (ctx) => action(ctx) } },
});

async function action({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const body = (await request.json().catch(() => ({}))) as {
    thread_id?: string;
    kieli?: string;
  };

  const existing = await getIstunto(user.aimoUserId);
  if (existing?.vaihe === "haastattelu") {
    return new Response(JSON.stringify({ error: "Istunto on jo haastatteluvaiheessa" }), {
      status: 409,
      headers: NO_STORE,
    });
  }

  const threadId = body.thread_id?.trim() || existing?.threadId || null;
  if (!threadId) {
    return new Response(JSON.stringify({ error: "thread_id puuttuu" }), {
      status: 400,
      headers: NO_STORE,
    });
  }

  try {
    // T-12: olemassa olevaa säiettä ei voi sitoa omaan istuntoon, koska sen
    // aloittajaa ei voida todentaa. Muuten omistajattoman säikeen (esim.
    // epäonnistuneen poiston jäänteen) voisi "kaapata" ja lukea.
    if (threadId !== existing?.threadId) {
      const cp = await initCheckpointer();
      if (await cp.getTuple({ configurable: { thread_id: threadId } })) {
        return new Response(JSON.stringify({ error: "Säie on jo olemassa" }), {
          status: 409,
          headers: NO_STORE,
        });
      }
    }

    const istunto = await aloitaHaastatteluIstunto(user.aimoUserId, {
      threadId,
      kieli: String(body.kieli || existing?.kieli || "fi"),
      tutkintoId: existing?.tutkintoId ?? null,
      osaamisalaKoodi: existing?.osaamisalaKoodi ?? null,
      esitietolomake: existing?.esitietolomake ?? null,
    });
    return new Response(JSON.stringify(istunto), { status: 200, headers: NO_STORE });
  } catch (e) {
    logger.error("istunnot/oma/aloita-haastattelu failed:", (e as Error)?.message);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: NO_STORE,
    });
  }
}
