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

import { LlmAsetuksetUpdate } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { invalidateLlmConfigCache } from "../../../../langgraph/llmConfig";
import {
  getLlmAsetukset,
  isApiKeyHidden,
  presentLlmAsetukset,
  upsertLlmAsetukset,
} from "../../../../services/llmAsetuksetService";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `GET/PUT /api/internal/admin/llm` → LLM (OpenAI) -asetusten luku ja tallennus.
 * Toisin kuin `config/teema`, sisältö on arkaluonteista
 * (API-avain), joten reitti vaatii UIApp:n välittämän identiteetin
 * (`resolveRequestUser`). Varsinainen pääkäyttäjävaltuutus tehdään UIApp:n
 * `isAdmin`-portilla; ProcessingApp resolvoi muokkaajan auditia varten ja
 * invalidoi asetusvälimuistin tallennuksen jälkeen.
 */
export const Route = createFileRoute("/api/internal/admin/llm")({
  server: {
    handlers: {
      GET: (ctx) => getHandler(ctx),
      PUT: (ctx) => putHandler(ctx),
    },
  },
});

async function getHandler({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();
  try {
    // `presentLlmAsetukset` riisuu API-avaimen, kun `OPENAI_HIDE_API_KEY` on päällä.
    return json(presentLlmAsetukset(await getLlmAsetukset()));
  } catch (e) {
    logger.error("admin/llm GET failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}

async function putHandler({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const raw = await request.json().catch(() => null);
  const parsed = LlmAsetuksetUpdate.safeParse(raw);
  if (!parsed.success) {
    return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
  }

  try {
    const update = { ...parsed.data };
    // Piilotustilassa tyhjä avainkenttä tarkoittaa "säilytä nykyinen avain":
    // UI ei koskaan saa avainta nähtäväkseen, joten tyhjän arvon ei pidä
    // ylikirjoittaa tallennettua avainta. Uuden avaimen syöttö korvaa silti.
    if (isApiKeyHidden() && update.apiKey.trim() === "") {
      const current = await getLlmAsetukset();
      update.apiKey = current.apiKey;
    }

    await upsertLlmAsetukset(update, { aimoUserId: user.aimoUserId, entraUpn: user.entraUpn });
    // Mitätöi prosessivälimuisti, jotta uudet LLM-kutsut käyttävät uutta arvoa heti.
    invalidateLlmConfigCache();
    return json(presentLlmAsetukset(await getLlmAsetukset()));
  } catch (e) {
    logger.error("admin/llm PUT failed:", (e as Error)?.message);
    return json({ error: "Internal server error" }, 500);
  }
}
