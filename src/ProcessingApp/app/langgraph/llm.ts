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
import { getLlmRuntime } from "./llmConfig";

export type LLMResponseType = "text" | "json" | "html";

export interface RunLLMOptions {
  prompt: string;

  timeoutMs?: number;

  responseType: LLMResponseType;

  model?: "chat" | "think";

  tag?: string;

  maxAttempts?: number;

  /**
   * Valinnainen kelpoisuustarkistus jäsennetylle vastaukselle. Ilman tätä
   * uusintayritys tehdään vain jäsentymättömälle vastaukselle, jolloin
   * jäsentyvä mutta kutsujan skeemaan sopimaton vastaus jäisi ainoaksi
   * yritykseksi. Palauta `false`, jolloin ajuri yrittää uudelleen ja päätyy
   * lopulta `null`iin.
   */
  validate?: (parsed: unknown) => boolean;
}

function stripCodeFences(raw: string): string {
  let content = String(raw ?? "").trim();

  content = content
    .replace(/^```(?:json|markdown|md|text|html)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  content = content.replace(/^"+|"+$/g, "").trim();
  return content;
}

function tryParseJsonLoose(raw: string): unknown {
  const text = stripCodeFences(raw);
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    const braceStart = text.indexOf("{");
    const braceEnd = text.lastIndexOf("}");
    const bracketStart = text.indexOf("[");
    const bracketEnd = text.lastIndexOf("]");

    let start = -1;
    let end = -1;

    if (braceStart !== -1 && braceEnd > braceStart) {
      start = braceStart;
      end = braceEnd;
    }
    if (bracketStart !== -1 && bracketEnd > bracketStart) {
      if (start === -1 || bracketEnd - bracketStart > end - start) {
        start = bracketStart;
        end = bracketEnd;
      }
    }

    if (start !== -1 && end > start) {
      const slice = text.slice(start, end + 1);
      try {
        return JSON.parse(slice);
      } catch {
        return null;
      }
    }

    return null;
  }
}

async function invokeOnce(options: RunLLMOptions): Promise<unknown | null> {
  const { prompt, timeoutMs, responseType, model = "chat", tag } = options;

  const { client: llm, timeoutMultiplier } = await getLlmRuntime(model);
  const effectiveTimeout =
    typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? Math.round(timeoutMs * timeoutMultiplier)
      : undefined;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId =
    controller && effectiveTimeout ? setTimeout(() => controller.abort(), effectiveTimeout) : null;

  const label = tag ? `[LLM:${tag}]` : "[LLM]";

  try {
    const res = await llm.invoke(prompt, {
      signal: controller?.signal,
    });

    const raw = res?.content ?? "";
    const stripped = stripCodeFences(String(raw));

    if (!stripped) {
      return null;
    }

    if (responseType === "json") {
      const parsed = tryParseJsonLoose(stripped);
      if (parsed == null) {
        return null;
      }

      if (typeof parsed === "object" && parsed !== null) {
        return parsed;
      }
      return null;
    }

    return stripped;
  } catch (err) {
    const virhe = err as { message?: unknown; status?: unknown; name?: unknown } | null | undefined;
    const message = String(virhe?.message || err || "");
    const status = virhe?.status;
    const aborted = virhe?.name === "AbortError";

    if (aborted) {
      logger.warn(`${label} LLM call aborted after ${effectiveTimeout} ms: ${message}`);
    } else if (status) {
      logger.warn(`${label} LLM call failed with status=${status}: ${message}`);
    } else {
      logger.warn(`${label} LLM call failed: ${message}`);
    }

    return null;
  } finally {
    if (timeoutId != null) {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Testi-override LLM-ajurille. Tuotantokoodi ei aseta tätä; arvo asetetaan vain
 * `__setLlmRunnerForTests`-hookilla yksikkötesteistä, jotta koko haastattelu-flow
 * (analysoiVastaus / muodostaKysymys / raportti / generoiVastaus) voidaan ajaa
 * deterministisesti ilman oikeaa LLM-kutsua. Stub voi reitittää vastauksen
 * `options.tag`:n perusteella.
 *
 * Override korvaa yksittäisen mallikutsun, ei uusinta- ja validointilogiikkaa:
 * stubattu vastaus kulkee samojen `maxAttempts`- ja `validate`-sääntöjen läpi
 * kuin oikea vastaus, jotta testit kattavat myös ne.
 */
type LlmRunner = (options: RunLLMOptions) => Promise<unknown | null>;
let llmRunnerOverride: LlmRunner | null = null;

/**
 * @internal Tarkoitettu vain yksikkötestien käyttöön. Aseta `null` palauttaaksesi
 * oikean LLM-ajurin käyttöön.
 */
export function __setLlmRunnerForTests(fn: LlmRunner | null): void {
  llmRunnerOverride = fn;
}

export async function runLLMWithRetry(options: RunLLMOptions): Promise<unknown | null> {
  const kutsuMallia = llmRunnerOverride ?? invokeOnce;

  const { maxAttempts: rawMaxAttempts, validate } = options;
  const maxAttempts = Math.max(
    1,
    Number.isFinite(rawMaxAttempts as number) ? (rawMaxAttempts as number) : 2,
  );

  let attempt = 0;
  let lastResult: unknown | null = null;

  while (attempt < maxAttempts) {
    lastResult = await kutsuMallia(options);

    const kelpaa =
      typeof lastResult === "string"
        ? lastResult.trim().length > 0
        : lastResult !== null && lastResult !== undefined;

    if (kelpaa && (!validate || validate(lastResult))) {
      return lastResult;
    }

    attempt += 1;
  }

  const label = options.tag ? `[LLM:${options.tag}]` : "[LLM]";
  logger.error(`${label} LLM call failed after ${maxAttempts} attempt(s)`);
  return null;
}
