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

import { type ErrorResponse, LuvatJaKortit, OpiskelijaProfiili } from "@ostu/models";
import { logger } from "@ostu/utils";
import outdent from "outdent";
import { runLLMWithRetry } from "../../../langgraph/llm";
import { EperusteetService } from "../../../services/eperusteetService";

export async function action({ request }: { request: Request }) {
  try {
    const body = await request.json().catch(() => ({}) as any);

    const rawProfile = body?.opiskelijaProfiili ?? body;

    const validation = OpiskelijaProfiili.safeParse(rawProfile);
    if (!validation.success) {
      const first = validation.error.issues[0];
      const errorResponse: ErrorResponse = {
        error: `Virheellinen OpiskelijaProfiili: ${first?.message || "validointi epäonnistui"}`,
        field: first?.path?.join("."),
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const url = new URL(request.url);
    const tutkintoFromQuery =
      url.searchParams.get("tutkinto_id") || url.searchParams.get("tutkintoId");
    const tutkinto_id: string | undefined = body?.tutkinto_id || tutkintoFromQuery || undefined;
    if (!tutkinto_id) {
      const errorResponse: ErrorResponse = {
        error: "Missing tutkinto_id (query ?tutkinto_id= or in JSON body)",
      };
      return new Response(JSON.stringify(errorResponse), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    let tutkintoDetails: any = null;
    try {
      tutkintoDetails = await EperusteetService.getTutkintoDetails(String(tutkinto_id), "fi");
    } catch (e) {
      logger.error("tarkistaOpiskelija: ePerusteet fetch failed:", (e as Error)?.message);
      tutkintoDetails = null;
    }

    const opiskelijaProfiiliOriginal = rawProfile;

    const kehote = outdent`
      TEHTÄVÄ:
      - Saat opiskelijan profiilin (JSON) sekä tutkinnon tiedot.
      - Tehtäväsi on täyttää/korjata KAIKKI "liittyyTutkintoon"-kentät arvoihin { "liittyy" | "saattaa_liittya" | "ei_liity" } sen mukaan miten avainsanoja esiintyy tutkinnon tiedoissa.
      - Tämä koskee KAIKKIA esiintymiä koko JSONissa
      - ÄLÄ muuta mitään muita kenttiä tai arvoja.

      KIINTEÄ SÄÄNTÖ:
      - Peruskoulu (opinnot.perusKoulu) on AINA "ei_liity".
      - Ammatilliset koulutukset (opinnot.koulutukset) ovat AINA "liittyy".

      MUITA SÄÄNTÖJÄ:
      - Käytä "liittyy" vain, jos siinä on selkeä yhteys tutkinnon tiedoihin.
      - Käytä "saattaa_liittya", jos opiskelijalla on yli vuoden kestäneitä opintoja tai yli vuoden kestänyttä työkokemusta vaikka ne ei suoraan liittyisi tutkintoon.
      - Jos et ole varma liittyykö tutkintoon, käytä "saattaa_liittya".

      KENTTÄSIJOITTELU (TÄRKEÄÄ):
      - Lisää/korjaa "liittyyTutkintoon" VAIN seuraaviin objekteihin:
        * opinnot.perusKoulu
        * opinnot.koulutukset[n] (yksittäiset koulutusobjektit)
        * tyokokemus[n]
      - ÄLÄ lisää "liittyyTutkintoon" seuraaville tasoille:
        * juuritason objekti
        * opinnot (säiliö)
        * opinnot.koulutukset (taulukon säiliö, ei yksittäinen item)
        * opinnotUlkomailla (säiliö-objekti tai sen sisältämät opinnot)
        * luvatJaKortit (säiliö-objekti)
        * luvatJaKortit.items[n] (luvat/kortit eivät käytä tätä kenttää)
        * tyokokemus (taulukon säiliö)

      TUTKINNON TIEDOT (JSON):
      ${JSON.stringify(tutkintoDetails)}

      TÄYTETTÄVÄ OPISKELIJAN PROFIILI (JSON):
      ${JSON.stringify(opiskelijaProfiiliOriginal)}

      VAATIMUS: Palauta VAIN päivitetty OpiskelijaProfiili JSON-muodossa, ilman selityksiä tai koodiaitoja.`;

    let updatedProfile: any = opiskelijaProfiiliOriginal;
    let llmFailed = false;

    const parsed = await runLLMWithRetry({
      prompt: kehote,
      timeoutMs: 30_000,
      responseType: "json",
      model: "chat",
      tag: "tarkistaOpiskelija",
    });

    const normalizeLiittyyTutkintoon = (value: any): any => {
      if (value == null) return value;
      const raw = String(value).trim();
      if (raw === "liityy") return "liittyy";
      if (raw === "saattaa_liitya") return "saattaa_liittya";
      if (raw === "ei_liitty") return "ei_liity";
      return raw;
    };

    const luvatJaKortitIds: string[] = (LuvatJaKortit as unknown as { options: string[] }).options;
    const isLuvatJaKortitId = (id: any): boolean => {
      const v = String(id ?? "").trim();
      return luvatJaKortitIds.includes(v);
    };

    const applyLiittyyTutkintoonFixups = (obj: any): any => {
      if (!obj || typeof obj !== "object") return obj;

      if (Array.isArray(obj)) {
        return obj.map((item) => applyLiittyyTutkintoonFixups(item));
      }

      const clone: any = {};
      const korttiLike = isLuvatJaKortitId((obj as any)?.id);
      for (const [key, val] of Object.entries(obj)) {
        if (key === "liittyyTutkintoon") {
          if (korttiLike) {
            continue;
          }
          clone[key] = normalizeLiittyyTutkintoon(val);
        } else {
          clone[key] = applyLiittyyTutkintoonFixups(val);
        }
      }
      return clone;
    };

    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      updatedProfile = applyLiittyyTutkintoonFixups(parsed);
    } else {
      llmFailed = true;
      logger.error(
        "tarkistaOpiskelija: LLM invoke failed tai palautti virheellisen JSON-vastauksen (puuttuva objekti-juuri)",
      );
    }

    const normalizeProfile = (p: any) => {
      const clone = JSON.parse(JSON.stringify(p));
      let lkj = clone?.luvatJaKortit;

      if (Array.isArray(lkj)) {
        clone.luvatJaKortit = { items: lkj };
        lkj = clone.luvatJaKortit;
      } else if (!lkj || typeof lkj !== "object") {
        clone.luvatJaKortit = { items: [] };
        lkj = clone.luvatJaKortit;
      }

      Object.keys(lkj).forEach((key) => {
        if (key !== "items") {
          delete (lkj as any)[key];
        }
      });

      if (!Array.isArray(lkj.items)) lkj.items = [];

      lkj.items = (lkj.items as any[]).filter(Boolean).map((it: any) => {
        if (typeof it === "string") return { id: it };
        if (it && typeof it === "object") {
          const { id, kuvaus } = it as any;
          const item: any = {};
          if (id != null) item.id = id;
          if (kuvaus != null) item.kuvaus = kuvaus;
          return item;
        }
        return it;
      });

      if (clone.opinnotUlkomailla) {
        delete clone.opinnotUlkomailla.liittyyTutkintoon;
        if (Array.isArray(clone.opinnotUlkomailla.opinnot)) {
          clone.opinnotUlkomailla.opinnot = clone.opinnotUlkomailla.opinnot.map((it: any) => {
            if (it && typeof it === "object") {
              const { liittyyTutkintoon, ...rest } = it;
              return rest;
            }
            return it;
          });
        }
      }

      return clone;
    };

    const normalized = normalizeProfile(updatedProfile);

    if (llmFailed) {
      const errorResponse: ErrorResponse = { error: "Opiskelijaprofiilin tarkistus epäonnistui" };
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const finalValidation = OpiskelijaProfiili.safeParse(normalized);
    if (!finalValidation.success) {
      const first = finalValidation.error.issues[0];
      const errorResponse: ErrorResponse = {
        error: `LLM tuotti virheellisen opiskelijaprofiilin: ${first?.message || "validointi epäonnistui"}`,
        field: first?.path?.join("."),
      };
      logger.error(
        "tarkistaOpiskelija: LLM output validation failed:",
        JSON.stringify(errorResponse),
        "Normalized Output:",
        JSON.stringify(normalized, null, 2),
      );
      return new Response(JSON.stringify(errorResponse), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify(finalValidation.data), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("tarkistaOpiskelija.action failed:", (error as Error)?.message, error);
    const errorResponse: ErrorResponse = {
      error: "Internal server error",
    };
    return new Response(JSON.stringify(errorResponse), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
