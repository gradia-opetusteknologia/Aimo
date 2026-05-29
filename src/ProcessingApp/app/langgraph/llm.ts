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

import { ChatOpenAI } from "@langchain/openai";
import { logger } from "@ostu/utils";

const {
  OPENAI_API_KEY,
  OPENAI_ENDPOINT,
  OPENAI_CHAT_MODEL,
  OPENAI_THINK_MODEL,
  LLM_TIMEOUT_MULTIPLIER: _rawTimeoutMult,
} = process.env as Record<string, string | undefined>;

const LLM_TIMEOUT_MULTIPLIER: number =
  _rawTimeoutMult !== undefined && _rawTimeoutMult.trim() !== "" ? Number(_rawTimeoutMult) : 1.0;

export const Chat_LLM = new ChatOpenAI({
  model: OPENAI_CHAT_MODEL,

  configuration: {
    apiKey: OPENAI_API_KEY,
    baseURL: OPENAI_ENDPOINT,
  },
});

export const Think_LLM = new ChatOpenAI({
  model: OPENAI_THINK_MODEL || OPENAI_CHAT_MODEL,

  reasoning: { effort: "low" },
  configuration: {
    apiKey: OPENAI_API_KEY,
    baseURL: OPENAI_ENDPOINT,
  },
});

export type LLMResponseType = "text" | "json" | "html";

export interface RunLLMOptions {
  prompt: string;

  timeoutMs?: number;

  responseType: LLMResponseType;

  model?: "chat" | "think";

  tag?: string;

  maxAttempts?: number;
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

function tryParseJsonLoose(raw: string): any | null {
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

  const llm = model === "think" ? Think_LLM : Chat_LLM;
  const effectiveTimeout =
    typeof timeoutMs === "number" && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? Math.round(timeoutMs * LLM_TIMEOUT_MULTIPLIER)
      : undefined;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId =
    controller && effectiveTimeout ? setTimeout(() => controller.abort(), effectiveTimeout) : null;

  const label = tag ? `[LLM:${tag}]` : "[LLM]";

  try {
    const res = await llm.invoke(
      prompt as any,
      {
        signal: controller?.signal,
      } as any,
    );

    const raw = (res as any)?.content ?? "";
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
    const message = String((err as any)?.message || err || "");
    const status = (err as any)?.status;
    const aborted = (err as any)?.name === "AbortError";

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

export async function runLLMWithRetry(options: RunLLMOptions): Promise<unknown | null> {
  const { maxAttempts: rawMaxAttempts } = options;
  const maxAttempts = Math.max(
    1,
    Number.isFinite(rawMaxAttempts as number) ? (rawMaxAttempts as number) : 2,
  );

  let attempt = 0;
  let lastResult: unknown | null = null;

  while (attempt < maxAttempts) {
    lastResult = await invokeOnce(options);

    if (typeof lastResult === "string") {
      if (lastResult.trim().length > 0) {
        return lastResult;
      }
    } else if (lastResult !== null && lastResult !== undefined) {
      return lastResult;
    }

    attempt += 1;
  }

  const label = options.tag ? `[LLM:${options.tag}]` : "[LLM]";
  logger.error(`${label} LLM call failed after ${maxAttempts} attempt(s)`);
  return null;
}
