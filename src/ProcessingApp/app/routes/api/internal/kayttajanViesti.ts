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
  type ErrorResponse,
  VastaaKysymykseenRequest,
  type VastaaKysymykseenResponse,
  type VastauksenAnalyysi,
  type Viesti,
  type ViestinTila,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { getCheckpointer } from "../../../langgraph/checkpointer";
import { getHaastatteluGraph } from "../../../langgraph/graphs/haastattelu";
import { paivitaHaastatteluAktiivisuus } from "../../../services/analyticsService";
import { retryOnDbTokenExpiry } from "../../../utils/dbTokenRetry";
import { sanitizeUserInput } from "../../../utils/inputSanitization";

export async function action({ request }: { request: Request }) {
  try {
    const body = await request.json().catch(() => ({}) as any);
    const graph = await getHaastatteluGraph();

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

    const validationResult = VastaaKysymykseenRequest.safeParse({
      thread_id,
      viesti: body.viesti,
    });

    if (!validationResult.success) {
      const errorResponse: ErrorResponse = {
        error: "Invalid request data",
        field: validationResult.error.issues[0]?.path.join("."),
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const validatedData = validationResult.data;

    const tuple = await retryOnDbTokenExpiry(async () => {
      const cp = getCheckpointer();
      return await cp.getTuple({ configurable: { thread_id } });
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

    const userTextRaw =
      typeof validatedData.viesti === "string"
        ? validatedData.viesti
        : typeof (validatedData.viesti as any)?.viesti === "string"
          ? (validatedData.viesti as any).viesti
          : "";
    const userTextRawTrimmed = String(userTextRaw || "").trim();
    const userText = sanitizeUserInput(userTextRawTrimmed);
    if (!userText) {
      const errorResponse: ErrorResponse = {
        error: "Puuttuva viesti.viesti (käyttäjän vastaus)",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    await paivitaHaastatteluAktiivisuus(thread_id);

    const snapshot = await retryOnDbTokenExpiry(
      async () => await (await getHaastatteluGraph()).getState({ configurable: { thread_id } }),
    );
    const values = (snapshot as any)?.values ?? {};
    const aiheet = Array.isArray(values.aiheet) ? values.aiheet : [];
    const idxRaw = (values as any)?.nykyinenAiheIndeksi;
    const idx = Number.isInteger(Number(idxRaw)) ? Number(idxRaw) : 0;
    const aiheenNimi = aiheet[idx]?.nimi ?? aiheet[idx - 1]?.nimi ?? "";

    let update2: any;
    try {
      update2 = await retryOnDbTokenExpiry(
        async () =>
          await (await getHaastatteluGraph()).invoke(
            {
              entry: "vastaa",
              keskusteluHistoria: [
                {
                  id: randomUUID(),
                  date: new Date(),
                  role: "user",
                  aihe: aiheenNimi,
                  viesti: userText,
                  status: "vastaus",
                },
              ],
              threadId: thread_id,
            } as any,
            { configurable: { thread_id } },
          ),
      );
    } catch (e) {
      logger.error("kayttajanViesti.action LLM failed:", (e as Error)?.message);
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

    const replyAihe = String((lastEntry as any)?.aihe || "");

    const statusStr = String((lastEntry as any)?.status ?? "");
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

    const latestIntent = String((update2 as any)?.viimeisinIntentti || "");
    let latestAnalysis = String((update2 as any)?.viimeisinAnalyysi || "");
    const seuraavaKysymysTyyppi = String((update2 as any)?.seuraavaKysymysTyyppi || "");
    const keskustelunTila = String((update2 as any)?.keskustelunTila || "");

    const seuraavaToiminto: "esita_jatkokysymys" | "esita_uusi" | "seuraava_aihe" | "ei_toimintoa" =
      keskustelunTila === "uusi_aihe"
        ? "seuraava_aihe"
        : seuraavaKysymysTyyppi === "follow_up"
          ? "esita_jatkokysymys"
          : seuraavaKysymysTyyppi === "new"
            ? "esita_uusi"
            : "ei_toimintoa";

    if (!latestAnalysis && latestIntent === "seuraava_aihe") {
      latestAnalysis = "Käyttäjä pyysi siirtymistä seuraavaan aiheeseen.";
    }
    if (!latestAnalysis && latestIntent === "lopeta_haastattelu") {
      latestAnalysis = "Käyttäjä pyysi lopettamaan haastattelun.";
    }

    const vastauksenAnalyysi: VastauksenAnalyysi | undefined = latestIntent
      ? {
          intentio: latestIntent as any,
          analyysi: latestAnalysis,
          aihe: replyAihe,
          seuraavaToiminto,
        }
      : undefined;

    const response: VastaaKysymykseenResponse = vastauksenAnalyysi
      ? { viestit, vastauksenAnalyysi }
      : { viestit };

    return new Response(JSON.stringify(response), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("kayttajanViesti.action failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
