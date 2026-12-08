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
import { createFileRoute } from "@tanstack/react-router";
import { resolveRequestUser, unauthorizedResponse } from "../../../auth/serverAuth";
import { getCheckpointer, initCheckpointer } from "../../../langgraph/checkpointer";
import { getHaastatteluGraph } from "../../../langgraph/graphs/haastattelu";
import { poistaSaie } from "../../../langgraph/saikeenPoisto";
import type { AgentinTilaState } from "../../../langgraph/schemas/agentinTila";
import { EperusteetService } from "../../../services/eperusteetService";
import { aloitaHaastatteluIstunto } from "../../../services/istunnotService";
import { retryOnDbTokenExpiry } from "../../../utils/dbTokenRetry";
import { sanitizeDeepStrings } from "../../../utils/inputSanitization";

export const Route = createFileRoute("/api/internal/aloitaHaastattelu")({
  server: { handlers: { POST: (ctx) => action(ctx) } },
});

async function action({ request }: { request: Request }) {
  try {
    // Säie sidotaan heti aloittajan istuntoon, eikä omistajattomaan
    // säikeeseen pääse kukaan (`authorizeThreadAccess`). Ilman identiteettiä
    // haastattelua ei siksi aloiteta lainkaan.
    const user = await resolveRequestUser(request);
    if (!user) return unauthorizedResponse();

    await initCheckpointer();
    const body: {
      thread_id?: string;
      kieli?: unknown;
      profiili_id?: unknown;
      osaamisala_koodi?: unknown;
      tutkintonimike_koodi?: unknown;
      opiskelijaProfiili?: unknown;
    } = await request.json().catch(() => ({}));
    const headerThread = request.headers.get("x-thread-id")?.trim();
    const provided = body.thread_id || headerThread;
    const thread_id = provided || randomUUID();

    const validationResult = AloitaHaastatteluRequest.safeParse({
      thread_id: provided,
      kieli: body.kieli,
      // Profiili ratkaisee käytettävän konfiguraation (tutkinto + TOTSU +
      // osaamisala-/osa-/nimikevalinnat). Peruste (analytiikan tutkintoId)
      // resolvoidaan profiilista palvelinpuolella.
      profiili_id: body.profiili_id,
      // Osaamisala-koodi (valinnainen) välitetään
      // ProcessingApp:lle suunnitelma-noodia varten. `undefined` tulkitaan
      // niin että opiskelija ei ole valinnut osaamisalaa ("Ei vielä
      // valittu") tai tutkinnolla ei ole osaamisaloja.
      osaamisala_koodi: body.osaamisala_koodi,
      // Valittu tutkintonimike (valinnainen). Ei vaikuta sisällön
      // suodatukseen (se tehdään osaamisalan kautta), vaan kulkee raporttiin.
      tutkintonimike_koodi: body.tutkintonimike_koodi,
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
          error:
            "Säie on jo olemassa. Uutta haastattelua ei voi aloittaa olemassa olevalla thread_id:llä.",
        };
        return new Response(JSON.stringify(errorResponse), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    const profiiliIdNum = Number(validatedData.profiili_id);
    const profiiliIdIsInteger = Number.isInteger(profiiliIdNum) && Number.isFinite(profiiliIdNum);
    const allowedProfiiliIds = await EperusteetService.getValidProfiiliIds();
    const allowedAsNumbers = allowedProfiiliIds
      .map((id) => Number(id))
      .filter((n) => Number.isFinite(n));
    if (!profiiliIdIsInteger || !allowedAsNumbers.includes(profiiliIdNum)) {
      const errorResponse: ErrorResponse = {
        error: "Invalid profiili_id",
        allowed_ids: allowedAsNumbers,
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Peruste (analytiikan/raportin tutkintoId) resolvoidaan profiilista. Tämä
    // talletetaan analytiikkaan ryhmittelyä varten; ajonaikainen konfiguraatio
    // valitaan profiili-id:llä.
    const profiiliConfig = await EperusteetService.getTutkintoConfigForProfiili(
      String(profiiliIdNum),
    );
    const tutkintoIdNum = profiiliConfig ? Number(profiiliConfig.id) : Number.NaN;

    const kieliPromptMap: Record<Kieli, string> = {
      fi: "suomi",
      sv: "svenska",
      en: "american english",
    };
    const kieliPrompt = kieliPromptMap[validatedData.kieli as Kieli] || String(validatedData.kieli);
    const sanitizedProfile = sanitizeDeepStrings(validatedData.opiskelijaProfiili);
    let llmFailed = false;
    try {
      await retryOnDbTokenExpiry(
        async () =>
          await (await getHaastatteluGraph()).invoke(
            {
              entry: "aloitaHaastattelu",
              kieli: validatedData.kieli,
              kieliPrompt,
              tutkintoId: tutkintoIdNum,
              profiiliId: profiiliIdNum,
              osaamisalaKoodi: validatedData.osaamisala_koodi ?? null,
              tutkintonimikeKoodi: validatedData.tutkintonimike_koodi ?? null,
              opiskelijaProfiili: sanitizedProfile,
              threadId: thread_id,
            },
            { configurable: { thread_id } },
          ),
      );
    } catch (e) {
      llmFailed = true;
      logger.error("aloitaHaastattelu.action LLM failed:", (e as Error)?.message);
    }

    if (llmFailed) {
      await poistaSaie(thread_id);
      const errorResponse: ErrorResponse = { error: "Kielimallin kutsu epäonnistui" };
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const luotu = !provided;

    // Luo (tai päivitä) keskeneräinen istunto
    // haastatteluvaiheeseen ja liitä `thread_id`. Tämä lukitsee esitietolomakkeen
    // ja toimii reaaliaikatallennuksen kohteena (suunnitelma/historia kirjoitetaan
    // tähän riviin `thread_id`:n perusteella). Omistaja resolvoidaan UIApp:n
    // välittämistä Entra-otsakkeista.
    try {
      await aloitaHaastatteluIstunto(user.aimoUserId, {
        threadId: thread_id,
        kieli: String(validatedData.kieli),
        tutkintoId: Number.isFinite(tutkintoIdNum) ? tutkintoIdNum : null,
        profiiliId: profiiliIdNum,
        osaamisalaKoodi: validatedData.osaamisala_koodi ?? null,
        tutkintonimikeKoodi: validatedData.tutkintonimike_koodi ?? null,
        esitietolomake: sanitizedProfile,
      });
    } catch (e) {
      // Sitomaton säie olisi omistajaton eikä siihen pääsisi kukaan, joten se
      // poistetaan ja aloitus epäonnistuu kokonaan.
      logger.error("aloitaHaastattelu: istunnon tallennus epäonnistui", (e as Error)?.message);
      await poistaSaie(thread_id);
      const errorResponse: ErrorResponse = { error: "Istunnon tallennus epäonnistui" };
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const snapshot = await retryOnDbTokenExpiry(
      async () => await (await getHaastatteluGraph()).getState({ configurable: { thread_id } }),
    );
    const currentState: Partial<AgentinTilaState> = snapshot?.values ?? {};

    const responseBody: AloitaHaastatteluResponse = {
      thread_id,
      luotu,
      aiheet: (currentState.aiheet || []).map((a) => ({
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
