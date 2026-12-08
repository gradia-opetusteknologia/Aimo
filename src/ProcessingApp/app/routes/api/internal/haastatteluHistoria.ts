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

import type { ErrorResponse, HaastatteluJatkoResponse, Viesti } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { authorizeThreadAccess } from "../../../auth/serverAuth";
import { getCheckpointer, initCheckpointer } from "../../../langgraph/checkpointer";
import { getHaastatteluGraph } from "../../../langgraph/graphs/haastattelu";
import type { AgentinTilaState } from "../../../langgraph/schemas/agentinTila";

/** Sarjallista keskustelumerkinnän aikaleima ISO-merkkijonoksi (Viesti.date). */
function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  }
  return new Date().toISOString();
}

/**
 * Keskeneräisen haastattelun jatkaminen: palauta pysyvästä
 * LangGraph-checkpointista koko aiempi keskustelu, haastattelun aiheet ja tieto
 * siitä onko haastattelu jo päättynyt, jotta käyttöliittymä voi palauttaa
 * näkymän ja jatkaa samasta säikeestä. Hylätyt viestit (`hiddenMessageIds`)
 * palautetaan opiskelijalle itselleen; ne suljetaan pois vain analyysistä ja
 * pysyvästä historiasta.
 */
export const Route = createFileRoute("/api/internal/haastatteluHistoria")({
  server: { handlers: { GET: (ctx) => loader(ctx) } },
});

async function loader({ request }: { request: Request }) {
  try {
    const headerThreadId = request.headers.get("x-thread-id")?.trim();
    if (!headerThreadId) {
      const errorResponse: ErrorResponse = {
        error: "Missing thread_id. Provide X-Thread-Id header.",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const access = await authorizeThreadAccess(request, headerThreadId);
    if (!access.ok) return access.response;

    // Varmista checkpointerin alustus (idempotentti) ennen tilan lukua, kuten
    // aloitaHaastattelu tekee — muutoin getCheckpointer/getHaastatteluGraph
    // heittää, jos säiettä ei ole vielä alustettu tässä prosessissa.
    await initCheckpointer();
    const cp = getCheckpointer();
    const tuple = await cp.getTuple({ configurable: { thread_id: headerThreadId } });
    if (!tuple) {
      const errorResponse: ErrorResponse = {
        error: "Unknown thread_id",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const graph = await getHaastatteluGraph();
    const snapshot = await graph.getState({ configurable: { thread_id: headerThreadId } });
    const values: Partial<AgentinTilaState> = snapshot?.values ?? {};

    const rawHistoria = Array.isArray(values.keskusteluHistoria) ? values.keskusteluHistoria : [];

    // Hylätyt viestit (`hiddenMessageIds`) SAAVAT näkyä keskusteluhistoriassa: ne
    // ovat osa käyttäjälle näytettävää keskustelua. Hylkäys vaikuttaa vain
    // ANALYYSIIN — viestit suljetaan pois osaamisen tunnistuksesta ja raportista
    // (ks. `langgraph/nodes/raportti.ts`), ei tästä historianäkymästä.
    const historia: Viesti[] = rawHistoria.map((m) => ({
      id: String(m?.id ?? ""),
      date: toIso(m?.date),
      role: m?.role === "user" || m?.role === "system" ? m.role : "assistant",
      aihe: typeof m?.aihe === "string" ? m.aihe : "",
      viesti: typeof m?.viesti === "string" ? m.viesti : "",
      ...(m?.status ? { status: m.status } : {}),
    }));

    const aiheet = (Array.isArray(values.aiheet) ? values.aiheet : []).map((a) => ({
      nimi: String(a?.nimi || "").trim(),
    }));

    const paattynyt = historia.some((m) => m.status === "loppu");

    // Välitä checkpointin nykyinen keskustelun tila käyttöliittymälle, jotta se
    // voi tunnistaa keskeneräisen aihesiirtymän (aihe kuitattu valmiiksi, mutta
    // seuraavan aiheen kysymystä ei vielä generoitu) ja jatkaa sen automaattisesti.
    const sallitutTilat = ["jatka", "uusi_aihe", "loppu", "virhe", "vastaus", "lisatieto"];
    const ktRaw = String(values?.keskustelunTila ?? "");
    const keskustelunTila = sallitutTilat.includes(ktRaw)
      ? (ktRaw as HaastatteluJatkoResponse["keskustelunTila"])
      : undefined;

    const response: HaastatteluJatkoResponse = {
      historia,
      aiheet,
      paattynyt,
      ...(keskustelunTila ? { keskustelunTila } : {}),
    };

    return new Response(JSON.stringify(response), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("haastatteluHistoria.loader failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
