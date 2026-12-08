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

import type { LlmAsetukset, LlmTestErrorCode, LlmTestResponse } from "@ostu/models";
import { LLM_TEST_PROMPTS, LlmTestRequest } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../../auth/serverAuth";
import { buildChatModel } from "../../../../langgraph/llmConfig";
import { getLlmAsetukset, isApiKeyHidden } from "../../../../services/llmAsetuksetService";
import { apiAvainPuuttuu, tunnistaLlmTestivirhe } from "../../../../services/llmTestVirhe";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;

/** Kiinteä turva-aikakatkaisu testikutsulle, jottei pyyntö jää roikkumaan. */
const TEST_TIMEOUT_MS = 60_000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

/**
 * `POST /api/internal/admin/llm-test` → ajaa kiinteän testipromptin (`LLM_TEST_PROMPT`)
 * pyynnössä annetuilla (mahdollisesti tallentamattomilla) asetuksilla ja mittaa
 * OpenAI-kutsun keston. Ei tallenna mitään. Palauttaa promptin, vastauksen,
 * keston (ms) ja käytetyn mallin, jotta pääkäyttäjä voi verrata toimivuutta
 * UI:ssa näkyvään ihanneaikaan.
 */
export const Route = createFileRoute("/api/internal/admin/llm-test")({
  server: { handlers: { POST: (ctx) => action(ctx) } },
});

async function action({ request }: { request: Request }) {
  const user = await resolveRequestUser(request);
  if (!user) return unauthorizedResponse();

  const raw = await request.json().catch(() => null);
  const parsed = LlmTestRequest.safeParse(raw);
  if (!parsed.success) {
    return json({ error: "Invalid request", field: parsed.error.issues[0]?.path.join(".") }, 400);
  }

  const { target, config } = parsed.data;
  // Piilotustilassa UI ei lähetä avainta (kenttä on tyhjä), joten täydennetään
  // se tietokantaan tallennetulla avaimella, jotta testi toimii. Uuden avaimen
  // syöttö ohittaa täydennyksen.
  if (isApiKeyHidden() && apiAvainPuuttuu(config.apiKey)) {
    try {
      const stored = await getLlmAsetukset();
      config.apiKey = stored.apiKey;
    } catch (e) {
      logger.warn(`admin/llm-test: tallennetun avaimen luku epäonnistui: ${(e as Error)?.message}`);
    }
  }

  const model = target === "think" ? config.thinkModel || config.chatModel : config.chatModel;
  const prompt = LLM_TEST_PROMPTS[target];

  // Älä kutsu OpenAI-SDK:ta tyhjällä avaimella: SDK heittää harhaanjohtavan
  // "set OPENAI_API_KEY"-viestin, vaikka avain hallitaan asetussivulta.
  if (apiAvainPuuttuu(config.apiKey)) {
    return json(failBody(prompt, model, 0, "missing_api_key"));
  }

  // `LlmAsetuksetUpdate` on rakenteellisesti yhteensopiva `LlmAsetukset`:n kanssa.
  const client = buildChatModel(config as LlmAsetukset, target);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  const startedAt = performance.now();
  try {
    const res = await client.invoke(prompt, { signal: controller.signal });
    const elapsedMs = Math.round(performance.now() - startedAt);
    const content = (res as { content?: unknown })?.content;
    const responseText = typeof content === "string" ? content : String(content ?? "");
    const body: LlmTestResponse = {
      ok: true,
      prompt,
      response: responseText,
      elapsedMs,
      model,
    };
    return json(body);
  } catch (e) {
    const elapsedMs = Math.round(performance.now() - startedAt);
    const message = (e as Error)?.message ?? String(e);
    logger.warn(`admin/llm-test ${target} failed: ${message}`);
    // 200, jotta UI voi näyttää virheen sisäkkäin (ei BFF-tason 502).
    return json(failBody(prompt, model, elapsedMs, tunnistaLlmTestivirhe(message), message));
  } finally {
    clearTimeout(timeoutId);
  }
}

function failBody(
  prompt: string,
  model: string,
  elapsedMs: number,
  errorCode?: LlmTestErrorCode,
  error?: string,
): LlmTestResponse {
  return {
    ok: false,
    prompt,
    response: "",
    elapsedMs,
    model,
    errorCode,
    error: errorCode === "missing_api_key" ? "API-avain puuttuu" : error,
  };
}
