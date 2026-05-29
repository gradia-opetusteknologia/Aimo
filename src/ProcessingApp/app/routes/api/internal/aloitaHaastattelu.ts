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
import {
  AloitaHaastatteluRequest,
  type AloitaHaastatteluResponse,
  type ErrorResponse,
  type Kieli,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { getCheckpointer, initCheckpointer } from "../../../langgraph/checkpointer";
import { getHaastatteluGraph } from "../../../langgraph/graphs/haastattelu";
import { EperusteetService } from "../../../services/eperusteetService";
import { retryOnDbTokenExpiry } from "../../../utils/dbTokenRetry";
import { sanitizeDeepStrings } from "../../../utils/inputSanitization";

export async function action({ request }: { request: Request }) {
  try {
    await initCheckpointer();
    const body = await request.json().catch(() => ({}) as any);
    const headerThread = request.headers.get("x-thread-id")?.trim();
    const provided = body.thread_id || headerThread;
    const thread_id = provided || randomUUID();

    const validationResult = AloitaHaastatteluRequest.safeParse({
      thread_id: provided,
      kieli: body.kieli,
      tutkinto_id: body.tutkinto_id,
      opiskelijaProfiili: body.opiskelijaProfiili,
    });

    if (!validationResult.success) {
      const firstIssue = validationResult.error.issues[0];
      const errorResponse: ErrorResponse = {
        error: `Invalid request data: ${firstIssue?.message || "Missing required fields"}`,
        field: firstIssue?.path.join("."),
      };
      logger.debug("Validointivirhe:", validationResult.error.issues);
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const validatedData = validationResult.data;

    if (provided) {
      const tuple = await retryOnDbTokenExpiry(async () => {
        const cp = getCheckpointer();
        return await cp.getTuple({ configurable: { thread_id } });
      });
      if (tuple) {
        const errorResponse: ErrorResponse = {
          error: "Säie on jo olemassa. Uutta haastattelua ei voi aloittaa olemassa olevalla thread_id:llä.",
        };
        return new Response(JSON.stringify(errorResponse), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    const tutkintoIdNum = Number(validatedData.tutkinto_id);
    const tutkintoIdIsInteger = Number.isInteger(tutkintoIdNum) && isFinite(tutkintoIdNum);
    const allowedTutkintoIds = await EperusteetService.getValidTutkintoIds();
    const allowedAsNumbers = allowedTutkintoIds
      .map((id) => Number(id))
      .filter((n) => Number.isFinite(n));
    if (!tutkintoIdIsInteger || !allowedAsNumbers.includes(tutkintoIdNum)) {
      const errorResponse: ErrorResponse = {
        error: "Invalid tutkinto_id",
        allowed_ids: allowedAsNumbers,
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const graph = await getHaastatteluGraph();

    const kieliPromptMap: Record<Kieli, string> = {
      fi: "suomi",
      sv: "svenska",
      en: "american english",
    };
    const kieliPrompt = kieliPromptMap[validatedData.kieli as Kieli] || String(validatedData.kieli);
    const sanitizedProfile = sanitizeDeepStrings(validatedData.opiskelijaProfiili);
    let llmFailed = false;
    try {
      const update = await retryOnDbTokenExpiry(
        async () =>
          await (await getHaastatteluGraph()).invoke(
            {
              entry: "aloitaHaastattelu",
              kieli: validatedData.kieli,
              kieliPrompt,
              tutkintoId: tutkintoIdNum,
              opiskelijaProfiili: sanitizedProfile,
              threadId: thread_id,
            } as any,
            { configurable: { thread_id } },
          ),
      );
    } catch (e) {
      llmFailed = true;
      logger.error("aloitaHaastattelu.action LLM failed:", (e as Error)?.message);
    }

    if (llmFailed) {
      const errorResponse: ErrorResponse = { error: "Kielimallin kutsu epäonnistui" };
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const snapshot = await retryOnDbTokenExpiry(
      async () => await (await getHaastatteluGraph()).getState({ configurable: { thread_id } }),
    );
    const currentState = (snapshot as any)?.values ?? {};

    const luotu = !provided;

    const responseBody: AloitaHaastatteluResponse = {
      thread_id,
      luotu,
      aiheet: (currentState.aiheet || []).map((a: any) => ({
        nimi: String(a?.nimi || "").trim(),
      })),
    };

    const headers: Record<string, string> = { "Content-Type": "application/json" };

    return new Response(JSON.stringify(responseBody), {
      status: luotu ? 201 : 200,
      headers,
    });
  } catch (error) {
    logger.error("aloitaHaastattelu.action failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
