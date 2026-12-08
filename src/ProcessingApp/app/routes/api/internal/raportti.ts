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
  type ErrorResponse,
  type LocalizedString,
  RaporttiRequest,
  type RaporttiResponse,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { authorizeThreadAccess, resolveRequestUser } from "../../../auth/serverAuth";
import { getCheckpointer } from "../../../langgraph/checkpointer";
import { getHaastatteluGraph } from "../../../langgraph/graphs/haastattelu";
import type { AgentinTilaState } from "../../../langgraph/schemas/agentinTila";
import { EperusteetService, type Lang } from "../../../services/eperusteetService";
import { haeSaikeenRaportti, tallennaValmisRaportti } from "../../../services/raportitService";

export const Route = createFileRoute("/api/internal/raportti")({
  server: { handlers: { POST: (ctx) => action(ctx) } },
});

async function action({ request }: { request: Request }) {
  try {
    const body: { thread_id?: string } = await request.json().catch(() => ({}));
    const headerThread = request.headers.get("x-thread-id")?.trim();
    const thread_id = body.thread_id || headerThread;

    if (!thread_id) {
      const errorResponse: ErrorResponse = {
        error: "Missing thread_id. Provide in JSON body or X-Thread-Id header.",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const access = await authorizeThreadAccess(request, thread_id);
    if (!access.ok) {
      const tallennettu =
        access.response.status === 404 ? await tallennettuRaportti(request, thread_id) : null;
      return tallennettu ?? access.response;
    }

    const validationResult = RaporttiRequest.safeParse({
      thread_id,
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

    const graph = await getHaastatteluGraph();
    const cp = getCheckpointer();
    const tuple = await cp.getTuple({ configurable: { thread_id } });
    if (!tuple) {
      // Rinnakkainen pyyntö on voinut tallentaa raportin ja poistaa säikeen
      // omistajuustarkistuksen jälkeen.
      const tallennettu = await tallennettuRaportti(request, thread_id);
      if (tallennettu) return tallennettu;
      const errorResponse: ErrorResponse = {
        error: "Unknown thread_id",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const config = { configurable: { thread_id } };

    let state: AgentinTilaState;
    try {
      logger.debug("raportti.action invoking graph with entry: raportti");
      state = await graph.invoke({ entry: "raportti", threadId: thread_id }, config);
    } catch (e) {
      const msg = String((e as Error)?.message || "");
      if (msg.includes("keskusteluhistoria is empty")) {
        return new Response(JSON.stringify({ error: msg } satisfies ErrorResponse), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      logger.error("raportti.action LLM failed:", (e as Error)?.message);
      const errorResponse: ErrorResponse = { error: "Kielimallin kutsu epäonnistui" };
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const current = state.raportti ?? null;

    const tutkintoId = String(state.tutkintoId ?? "");
    // Lukupolku ajetaan profiilin tunnisteella; `tutkintoId` jää näytön/raportin
    // ankkuriksi ja analytiikkaan.
    const profiiliId = String(state.profiiliId ?? "");
    const tutkinnonNimi = String(state.tutkinnonNimi ?? "");
    const rawLang = state.kieli;
    const kieli: Lang = rawLang === "sv" || rawLang === "en" ? rawLang : "fi";
    // Opiskelijan valitsema osaamisala (null = ei valittu tai
    // tutkinnolla ei ole osaamisaloja). Käytetään sekä osaamisalan nimen
    // resolvointiin raporttiin että tallennuksen `kohdeOsaamisalaKoodi`-kenttään.
    const osaamisalaKoodi: string | null = state.osaamisalaKoodi ?? null;
    // Opiskelijan valitsema tutkintonimike (koodiarvo) raporttiin.
    const tutkintonimikeKoodi: string | null = state.tutkintonimikeKoodi ?? null;

    const normalizeScope = (v: unknown): number => {
      if (typeof v === "number" && Number.isFinite(v)) return v;
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };
    const normalizeUnit = (v: unknown): string => {
      const raw = String(v ?? "")
        .trim()
        .toUpperCase();
      if (raw === "OSAAMISPISTE") return "osp";
      if (!raw) return "osp";
      return raw.toLowerCase();
    };

    let laajuus = 0;
    let laajuusYksikko = "osp";
    let tutkinnonNimiLocalized: LocalizedString = {};
    let tutkintoNimikeLocalized: LocalizedString = {};
    let osaamisalaNimiLocalized: LocalizedString | undefined;
    let valittuTutkintonimikeLocalized: LocalizedString | undefined;
    // Tosi, kun tutkinnolla on osaamisaloja mutta valintaa ei ole tehty.
    let osaamisalaEiValittu = false;
    try {
      if (profiiliId) {
        const details = await EperusteetService.getTutkintoDetailsLocalized(profiiliId);
        laajuus = normalizeScope(details?.laajuus);
        laajuusYksikko = normalizeUnit(details?.laajuusYksikko);
        tutkinnonNimiLocalized = details?.nimi ?? {};
        const nimikkeet = Array.isArray(details?.tutkintonimikkeet)
          ? details.tutkintonimikkeet
          : [];
        if (nimikkeet.length > 0 && nimikkeet[0]?.nimi) {
          tutkintoNimikeLocalized = nimikkeet[0].nimi;
        }
        // Liitä valitun osaamisalan lokalisoitu nimi raporttiin,
        // jotta sekä web-näkymä että PDF voivat näyttää "Osaamisala: <nimi>".
        const osaamisalat = Array.isArray(details?.osaamisalat) ? details.osaamisalat : [];
        if (osaamisalaKoodi) {
          const oa = osaamisalat.find((o) => String(o?.koodiarvo) === String(osaamisalaKoodi));
          if (oa?.nimi) {
            osaamisalaNimiLocalized = oa.nimi;
          }
        } else if (osaamisalat.length > 0) {
          // Valinta on tekemättä, vaikka tutkinnolla on osaamisaloja.
          osaamisalaEiValittu = true;
        }
        // Valitun tutkintonimikkeen lokalisoitu nimi. Suositaan paria,
        // joka vastaa valittua osaamisalaa (jaetut PT-nimikkeet usean
        // osaamisalan alla), muutoin ensimmäinen arvon osuma.
        if (tutkintonimikeKoodi) {
          const arvonOsumat = nimikkeet.filter(
            (n) => String(n?.tutkintonimikeArvo) === String(tutkintonimikeKoodi),
          );
          const osuma =
            arvonOsumat.find(
              (n) => String(n?.osaamisalaKoodi ?? "") === String(osaamisalaKoodi ?? ""),
            ) ?? arvonOsumat[0];
          if (osuma?.nimi) valittuTutkintonimikeLocalized = osuma.nimi;
        }
      }
    } catch (e) {
      logger.warn(
        "raportti.action: tutkinnon metatietojen ratkaisu epäonnistui",
        (e as Error)?.message,
      );
    }

    // Fallback: jos ePerusteet-haku epäonnistui mutta state.tutkinnonNimi on
    // tiedossa, käytetään sitä alkuperäisen kielen arvona, jotta vastauksessa
    // on edes yksi näytettävä nimi.
    if (Object.keys(tutkinnonNimiLocalized).length === 0 && tutkinnonNimi) {
      tutkinnonNimiLocalized = { [kieli]: tutkinnonNimi } as LocalizedString;
    }
    if (Object.keys(tutkintoNimikeLocalized).length === 0 && tutkinnonNimi) {
      tutkintoNimikeLocalized = { [kieli]: tutkinnonNimi } as LocalizedString;
    }
    laajuusYksikko = normalizeUnit(laajuusYksikko);

    const tutkinto = {
      id: tutkintoId,
      nimi: tutkinnonNimiLocalized,
      laajuus,
      laajuusYksikko,
      tutkintoNimike: tutkintoNimikeLocalized,
      ...(osaamisalaNimiLocalized ? { osaamisala: osaamisalaNimiLocalized } : {}),
      ...(osaamisalaEiValittu ? { osaamisalaEiValittu: true } : {}),
      ...(valittuTutkintonimikeLocalized
        ? { valittuTutkintonimike: valittuTutkintonimikeLocalized }
        : {}),
    };
    const response: RaporttiResponse = {
      tutkinto,
      raportti: current,
      alkuperainenKieli: kieli,
    };

    // Tallenna valmis raportti (raportti_data = täysi
    // lokalisoitu RaporttiResponse) ja poista vastaava keskeneräinen istunto
    // atomisesti. Omistaja resolvoidaan istunnon `thread_id`:n perusteella.
    // Tallennus poistaa myös säikeen välitilan; saman säikeen uusintakutsu saa
    // tallennetun raportin (`tallennettuRaportti`).
    let tallennettiin: boolean | null = null;
    try {
      tallennettiin = await tallennaValmisRaportti(thread_id, response, {
        kohdeTutkintoId: Number(tutkintoId) || 0,
        kohdeProfiiliId: Number(profiiliId) || null,
        kohdeOsaamisalaKoodi: osaamisalaKoodi,
        alkuperainenKieli: kieli,
      });
    } catch (e) {
      logger.error("raportti.action: raportin tallennus epäonnistui", (e as Error)?.message);
    }
    if (tallennettiin === false) {
      // Rinnakkainen pyyntö ehti tallentaa raportin. Palautetaan se, jotta
      // näytetty raportti ja siitä tallennettavat PDF:t vastaavat tallennettua.
      const tallennettu = await tallennettuRaportti(request, thread_id);
      if (tallennettu) return tallennettu;
    }

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    logger.error("raportti.action failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

/**
 * Raportin tallennus poistaa säikeen, joten jos vastaus katosi matkalla ja
 * opiskelija yrittää uudelleen, säiettä ei enää ole. Palautetaan silloin
 * kutsujan samasta säikeestä muodostettu tallennettu raportti, tai `null`
 * (myös virhetilanteessa, jolloin kutsuja jatkaa omalla vastauksellaan).
 */
async function tallennettuRaportti(request: Request, threadId: string): Promise<Response | null> {
  try {
    const user = await resolveRequestUser(request);
    if (!user) return null;
    const meta = await haeSaikeenRaportti(user.aimoUserId, threadId);
    if (!meta) return null;
    logger.info("raportti.action: palautetaan saman säikeen tallennettu raportti");
    return new Response(JSON.stringify(meta.raporttiData satisfies RaporttiResponse), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (e) {
    logger.warn(
      "raportti.action: tallennetun raportin haku epäonnistui",
      e instanceof Error ? e.message : String(e),
    );
    return null;
  }
}
