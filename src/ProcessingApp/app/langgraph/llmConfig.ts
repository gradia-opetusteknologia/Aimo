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

/**
 * LLM (OpenAI) -asetusten ajonaikainen lähde.
 *
 * Asetukset luetaan ProcessingAppin tietokannasta (`llm_asetukset`-singleton)
 * yksinkertaisella prosessitasoisella välimuistilla (TTL), jottei jokainen
 * LLM-kutsu tee tietokantakyselyä. Välimuisti invalidoidaan tallennuksen
 * yhteydessä (`invalidateLlmConfigCache`), joten uusi arvo tulee käyttöön heti.
 *
 * `OPENAI_*`- ja `LLM_TIMEOUT_MULTIPLIER`-ympäristömuuttujat ovat sallittuja
 * VAIN ei-tuotannossa (kehitys + yksikkö-/Playwright-testit): niillä tuodaan
 * asetukset paikalliseen ajoon ja testeihin, joiden ei tarvitse lukea
 * tietokantaa. TUOTANNOSSA tietokanta on ainoa runtime-lähde — env-arvoja ei
 * käytetä edes varakeinona, vaan tallennettuja (myös tyhjiä) arvoja käytetään
 * sellaisenaan. (Boot voi siementää `OPENAI_ENDPOINT`:n tietokantaan Azure-
 * Foundry-envistä; sen jälkeen tämä polku lukee vain DB:tä.)
 * Sama portti kuin esim. `jakolinkkiClient.ts`:ssä.
 */

import { ChatOpenAI } from "@langchain/openai";
import type { LlmAsetukset, LlmReasoningEffort } from "@ostu/models";
import { DEFAULT_LLM_ASETUKSET, LLM_TIMEOUT_MULTIPLIER_DEFAULT } from "@ostu/models";
import { logger } from "@ostu/utils";
import { getLlmAsetukset } from "../services/llmAsetuksetService";

export type LlmTarget = "chat" | "think";

/** Asetusvälimuistin elinikä. Tallennus invalidoi välimuistin välittömästi. */
const TTL_MS = 60_000;

/**
 * `OPENAI_*`-ympäristömuuttujat ovat sallittuja vain ei-tuotannossa (kehitys +
 * testit). Arvioidaan kutsukohtaisesti (ei moduulivakiona), jotta testit voivat
 * asettaa `NODE_ENV`:n ajon aikana (vrt. `jakolinkkiClient.ts`).
 */
function envLlmAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

let cached: LlmAsetukset | null = null;
let fetchedAt = 0;

type CachedClient = { sig: string; client: ChatOpenAI; model: string };
let chatClient: CachedClient | null = null;
let thinkClient: CachedClient | null = null;

/**
 * Lukee asetukset ympäristömuuttujista. Varakeino, joka vastaa aiempaa
 * env-pohjaista käytöstä: chat ilman reasoning effortia, think effortilla "low".
 */
function envConfig(): LlmAsetukset {
  const raw = process.env.LLM_TIMEOUT_MULTIPLIER;
  const timeoutMultiplier =
    raw !== undefined && raw.trim() !== "" && Number.isFinite(Number(raw))
      ? Number(raw)
      : LLM_TIMEOUT_MULTIPLIER_DEFAULT;
  const chatModel = process.env.OPENAI_CHAT_MODEL ?? "";
  return {
    endpoint: process.env.OPENAI_ENDPOINT ?? "",
    apiKey: process.env.OPENAI_API_KEY ?? "",
    chatModel,
    chatReasoningEffort: null,
    thinkModel: process.env.OPENAI_THINK_MODEL || chatModel,
    thinkReasoningEffort: "low",
    timeoutMultiplier,
  };
}

/**
 * Palauttaa voimassa olevat LLM-asetukset välimuistista, hakien ne tarvittaessa
 * tietokannasta. Ei koskaan heitä: DB-virheessä palautetaan ei-tuotannossa
 * env-pohjaiset arvot ja tuotannossa sisäänrakennetut oletukset.
 */
export async function getLlmConfig(): Promise<LlmAsetukset> {
  const now = Date.now();
  if (cached && now - fetchedAt < TTL_MS) return cached;

  let value: LlmAsetukset;
  try {
    value = await getLlmAsetukset();
    // Vain kehitys/testit: täydennä DB:stä puuttuva endpoint/avain envistä, jotta
    // paikallinen ajo toimii ilman hallinta-UI:n täyttöä. Tuotannossa DB on ainoa
    // lähde, joten tallennettuja (myös tyhjiä) arvoja käytetään sellaisenaan.
    if (envLlmAllowed() && (!value.endpoint || !value.apiKey)) {
      const env = envConfig();
      if (env.endpoint && env.apiKey) value = env;
    }
  } catch (e) {
    // DB-luku epäonnistui. Kehityksessä/testeissä (esim. ei DatabaseContextia
    // Playwright-LLM-testeissä) käytetään env-arvoja, jottei testien tarvitse
    // lukea tietokantaa. Tuotannossa env ei ole sallittu → palautetaan turvalliset
    // oletukset (tyhjät salaisuudet) eikä kaadeta LLM-polkua.
    if (envLlmAllowed()) {
      value = envConfig();
    } else {
      logger.warn(`LLM-asetusten luku tietokannasta epäonnistui: ${(e as Error)?.message ?? e}`);
      value = { ...DEFAULT_LLM_ASETUKSET };
    }
  }

  cached = value;
  fetchedAt = now;
  return value;
}

/**
 * Mitätöi asetus- ja client-välimuistin, jotta seuraava kutsu lukee tuoreet
 * arvot. Kutsutaan ProcessingAppin tallennusreitiltä (`PUT /api/internal/admin/llm`)
 * heti onnistuneen tallennuksen jälkeen.
 */
export function invalidateLlmConfigCache(): void {
  cached = null;
  fetchedAt = 0;
  chatClient = null;
  thinkClient = null;
}

function resolveModel(config: LlmAsetukset, target: LlmTarget): string {
  return target === "think" ? config.thinkModel || config.chatModel : config.chatModel;
}

function resolveEffort(config: LlmAsetukset, target: LlmTarget): LlmReasoningEffort | null {
  return target === "think" ? config.thinkReasoningEffort : config.chatReasoningEffort;
}

/**
 * Rakentaa `ChatOpenAI`-clientin annetuista asetuksista. `reasoning`-parametri
 * lähetetään vain, kun kohteen reasoning effort on asetettu (ei-päättelevillä
 * chat-malleilla se jätetään pois). Vientiä käytetään myös testireitillä, joka
 * rakentaa kertakäyttöisen clientin lomakkeen (tallentamattomista) arvoista.
 */
export function buildChatModel(config: LlmAsetukset, target: LlmTarget): ChatOpenAI {
  const model = resolveModel(config, target);
  const effort = resolveEffort(config, target);
  const fields: ConstructorParameters<typeof ChatOpenAI>[0] = {
    model,
    configuration: {
      apiKey: config.apiKey,
      baseURL: config.endpoint,
    },
  };
  if (effort) {
    // `effort` voi olla myös "minimal", joka ei välttämättä ole LangChainin
    // reasoning-unionissa; kavennetaan tyyppi tällä asetuksella.
    (fields as { reasoning?: { effort: string } }).reasoning = { effort };
  }
  return new ChatOpenAI(fields);
}

function signature(config: LlmAsetukset, target: LlmTarget): string {
  return JSON.stringify([
    config.endpoint,
    config.apiKey,
    resolveModel(config, target),
    resolveEffort(config, target),
  ]);
}

/**
 * Palauttaa tuotantokutsulle (välimuistitetun) clientin sekä ajonaikaiset
 * parametrit (malli + aikakatkaisukerroin). Client rakennetaan uudelleen vain
 * kun asetukset muuttuvat (signatuurivertailu), jottei jokainen LLM-kutsu luo
 * uutta `ChatOpenAI`-instanssia.
 */
export async function getLlmRuntime(
  target: LlmTarget,
): Promise<{ client: ChatOpenAI; model: string; timeoutMultiplier: number }> {
  const config = await getLlmConfig();
  const sig = signature(config, target);
  const slot = target === "think" ? thinkClient : chatClient;
  if (slot && slot.sig === sig) {
    return { client: slot.client, model: slot.model, timeoutMultiplier: config.timeoutMultiplier };
  }

  const model = resolveModel(config, target);
  const client = buildChatModel(config, target);
  const next: CachedClient = { sig, client, model };
  if (target === "think") thinkClient = next;
  else chatClient = next;
  return { client, model, timeoutMultiplier: config.timeoutMultiplier };
}
