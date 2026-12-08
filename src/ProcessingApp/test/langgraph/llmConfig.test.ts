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

import { DEFAULT_LLM_ASETUKSET } from "@ostu/models";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getLlmConfig, invalidateLlmConfigCache } from "../../app/langgraph/llmConfig";

/**
 * `OPENAI_*`-ympäristömuuttujat ovat sallittuja vain ei-tuotannossa (kehitys +
 * yksikkö-/Playwright-testit). Näissä testeissä ei ole `DatabaseContext`:ia, joten
 * `getLlmAsetukset()` heittää ja `getLlmConfig` ajautuu varakeinopolkuun — juuri
 * sen halutaan käyttävän envistä ilman tietokantalukua. Tuotannossa env on kielletty
 * runtime-polulla ja palautetaan sisäänrakennetut oletukset (tyhjät salaisuudet).
 * Boot voi silti kirjoittaa `OPENAI_ENDPOINT`:n tietokantaan tuotannossa; se ei
 * näy tässä testissä, koska DB-lukua ei ole.
 */
const LLM_ENV_KEYS = [
  "NODE_ENV",
  "OPENAI_ENDPOINT",
  "OPENAI_API_KEY",
  "OPENAI_CHAT_MODEL",
  "OPENAI_THINK_MODEL",
  "LLM_TIMEOUT_MULTIPLIER",
] as const;

const TEST_ENV = {
  OPENAI_ENDPOINT: "https://env.example.com/v1",
  OPENAI_API_KEY: "env-secret-key",
  OPENAI_CHAT_MODEL: "env-chat-model",
  OPENAI_THINK_MODEL: "env-think-model",
  LLM_TIMEOUT_MULTIPLIER: "2",
};

describe("llmConfig: getLlmConfig — env sallittu vain ei-tuotannossa", () => {
  const saved: Partial<Record<(typeof LLM_ENV_KEYS)[number], string | undefined>> = {};

  beforeEach(() => {
    for (const k of LLM_ENV_KEYS) saved[k] = process.env[k];
    invalidateLlmConfigCache();
    for (const [k, v] of Object.entries(TEST_ENV)) process.env[k] = v;
  });

  afterEach(() => {
    for (const k of LLM_ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    invalidateLlmConfigCache();
  });

  it("kehityksessä (NODE_ENV=development) käyttää env-arvoja ilman tietokantalukua", async () => {
    process.env.NODE_ENV = "development";
    const config = await getLlmConfig();
    expect(config.endpoint).toBe(TEST_ENV.OPENAI_ENDPOINT);
    expect(config.apiKey).toBe(TEST_ENV.OPENAI_API_KEY);
    expect(config.chatModel).toBe(TEST_ENV.OPENAI_CHAT_MODEL);
    expect(config.thinkModel).toBe(TEST_ENV.OPENAI_THINK_MODEL);
    expect(config.timeoutMultiplier).toBe(2);
  });

  it("testimoodissa (NODE_ENV=test) käyttää env-arvoja ilman tietokantalukua", async () => {
    process.env.NODE_ENV = "test";
    const config = await getLlmConfig();
    expect(config.endpoint).toBe(TEST_ENV.OPENAI_ENDPOINT);
    expect(config.apiKey).toBe(TEST_ENV.OPENAI_API_KEY);
  });

  it("tuotannossa (NODE_ENV=production) EI käytä enveä vaan palauttaa oletukset", async () => {
    process.env.NODE_ENV = "production";
    const config = await getLlmConfig();
    // Env-salaisuuksia ei oteta käyttöön tuotannossa.
    expect(config.endpoint).toBe("");
    expect(config.apiKey).toBe("");
    expect(config).toEqual({ ...DEFAULT_LLM_ASETUKSET });
  });
});
