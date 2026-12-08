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

import {
  isValidLlmEndpoint,
  LlmAsetuksetUpdate,
  normalizeLlmEndpoint,
  shouldBackfillLlmEndpoint,
} from "@ostu/models";
import { describe, expect, it } from "vitest";

const FOUNDRY = "https://esimerkki-foundry.cognitiveservices.azure.com";

function update(endpoint: string) {
  return {
    endpoint,
    apiKey: "sk-test",
    chatModel: "gpt-5.4",
    chatReasoningEffort: "minimal" as const,
    thinkModel: "gpt-5.4",
    thinkReasoningEffort: "low" as const,
    timeoutMultiplier: 1,
  };
}

describe("LLM-endpoint /v1", () => {
  it("hyväksyy tyhjän, /v1 ja /v1/", () => {
    expect(isValidLlmEndpoint("")).toBe(true);
    expect(isValidLlmEndpoint(`${FOUNDRY}/openai/v1`)).toBe(true);
    expect(isValidLlmEndpoint(`${FOUNDRY}/openai/v1/`)).toBe(true);
    expect(isValidLlmEndpoint("https://api.openai.com/v1")).toBe(true);
    expect(isValidLlmEndpoint("  https://api.openai.com/v1/  ")).toBe(true);
  });

  it("hylkää osoitteen ilman /v1-päätettä", () => {
    expect(isValidLlmEndpoint(FOUNDRY)).toBe(false);
    expect(isValidLlmEndpoint(`${FOUNDRY}/`)).toBe(false);
    expect(isValidLlmEndpoint(`${FOUNDRY}/openai`)).toBe(false);
    expect(isValidLlmEndpoint(`${FOUNDRY}/openai/`)).toBe(false);
    expect(isValidLlmEndpoint(`${FOUNDRY}/openai/deployments/gpt-5.4`)).toBe(false);
  });

  it("normalisoi /v1 → /v1/ ja jättää muun ennalleen", () => {
    expect(normalizeLlmEndpoint(`${FOUNDRY}/openai/v1`)).toBe(`${FOUNDRY}/openai/v1/`);
    expect(normalizeLlmEndpoint(`${FOUNDRY}/openai/v1/`)).toBe(`${FOUNDRY}/openai/v1/`);
    expect(normalizeLlmEndpoint("")).toBe("");
    expect(normalizeLlmEndpoint(`${FOUNDRY}/openai`)).toBe(`${FOUNDRY}/openai`);
  });

  it("backfillaa tyhjän ja vanhan Foundry-URL:n, ei kelvollista /v1-osoitetta", () => {
    expect(shouldBackfillLlmEndpoint("")).toBe(true);
    expect(shouldBackfillLlmEndpoint(FOUNDRY)).toBe(true);
    expect(shouldBackfillLlmEndpoint(`${FOUNDRY}/`)).toBe(true);
    expect(shouldBackfillLlmEndpoint(`${FOUNDRY}/openai/v1`)).toBe(false);
    expect(shouldBackfillLlmEndpoint(`${FOUNDRY}/openai/v1/`)).toBe(false);
    expect(shouldBackfillLlmEndpoint("https://api.openai.com/v1/")).toBe(false);
  });
});

describe("LlmAsetuksetUpdate.endpoint", () => {
  it("normalisoi /v1 trailing slashiksi", () => {
    const parsed = LlmAsetuksetUpdate.parse(update(`${FOUNDRY}/openai/v1`));
    expect(parsed.endpoint).toBe(`${FOUNDRY}/openai/v1/`);
  });

  it("hyväksyy jo kanonisen /v1/-osoitteen", () => {
    const parsed = LlmAsetuksetUpdate.parse(update(`${FOUNDRY}/openai/v1/`));
    expect(parsed.endpoint).toBe(`${FOUNDRY}/openai/v1/`);
  });

  it("hyväksyy tyhjän osoitteen", () => {
    const parsed = LlmAsetuksetUpdate.parse(update(""));
    expect(parsed.endpoint).toBe("");
  });

  it("hylkää osoitteen ilman /v1-päätettä", () => {
    expect(LlmAsetuksetUpdate.safeParse(update(FOUNDRY)).success).toBe(false);
    expect(LlmAsetuksetUpdate.safeParse(update(`${FOUNDRY}/openai`)).success).toBe(false);
  });
});
