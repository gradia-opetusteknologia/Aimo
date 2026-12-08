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
  type Kieli,
  type LocalizedString,
  type RaporttiMeta,
  type RaporttiOsaaminenKohtaType,
  type RaporttiRequest,
  type RaporttiResponse,
  resolveLocalizedStringWithMeta,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { z } from "zod";
import { processingAppFetch } from "~/api/fetchUtils";
import { GetThreadId } from "~/auth/authUtils";
import { entraHeaders } from "~/auth/serverAuth";
import { userFnMiddleware } from "~/auth/serverFnAuth";
import { KAIKKI_KIELET, pdfBuffersToBase64, renderRaporttiPdfs } from "~/pdf/renderRaportti.server";

const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" } as const;
const KIELET: readonly Kieli[] = ["fi", "sv", "en"] as const;

function isKieli(value: unknown): value is Kieli {
  return typeof value === "string" && (KIELET as readonly string[]).includes(value);
}

/**
 * Lähettää juuri muodostetut raportin PDF:t kaikilla kolmella kielellä taustalla
 * ProcessingAppiin talteen. Fire-and-forget.
 */
function persistPdfs(request: Request, pdfBase64: Record<Kieli, string>) {
  const headers = entraHeaders(request);
  if (!headers["x-entra-oid"]) {
    logger.warn("persistPdfs: EntraOid puuttuu, PDF:iä ei tallenneta");
    return;
  }
  logger.info("Tallennetaan raportti-PDF:t (fi/sv/en)");
  processingAppFetch("/api/internal/raportit/oma/pdf", {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(pdfBase64),
  })
    .then((res) => {
      if (!res.ok) {
        res.text().then((text) => logger.error(`persistPdfs responded ${res.status}: ${text}`));
      }
    })
    .catch((e) => {
      logger.error("persistPdfs fetch failed", e);
    });
}

/**
 * Tarkista, joutuiko jollekin näkyvälle ePerusteet-kentälle turvautumaan
 * fallback-kieleen. Palauttaa kenttäkohtaiset, ihmisluettavat merkinnät
 * muodossa "<kenttätyyppi>: <näytetty nimi>", jotta lokista näkee suoraan minkä
 * tutkinnon osan käännös ePerusteistä puuttuu.
 */
function collectFallbackFields(
  response: RaporttiResponse,
  pdfLang: Kieli,
  alkuperainenLang: Kieli,
): string[] {
  const fields: string[] = [];
  const check = (value: LocalizedString | null | undefined, kentta: string) => {
    const r = resolveLocalizedStringWithMeta(value ?? undefined, pdfLang, alkuperainenLang);
    if (r.fallback) fields.push(r.value ? `${kentta}: ${r.value}` : kentta);
  };
  const tutkinto = response.tutkinto;
  if (tutkinto) {
    check(tutkinto.nimi as LocalizedString, "tutkinnon nimi");
    check(tutkinto.tutkintoNimike as LocalizedString, "tutkintonimike");
  }
  const raportti = response.raportti;
  if (raportti && typeof raportti !== "string") {
    const walk = (node: RaporttiOsaaminenKohtaType | undefined) => {
      if (!node) return;
      if (node.type === "unit") {
        check(node.nimi, "tutkinnon osa");
        return;
      }
      if (node.type === "group") {
        if (node.nimi) check(node.nimi, "ryhmä");
        if (Array.isArray(node.osat)) {
          node.osat.forEach((child) => {
            walk(child);
          });
        }
      }
    };
    walk(raportti.osaaminenSuhteessaTutkintoon?.rakenne);
  }
  return fields;
}

/**
 * Muodostaa käyttäjän raportin JSON-vastauksena, joka sisältää raportin datan
 * lisäksi kaikki kolme PDF-kieliversiota base64-koodattuna. Säikeen tunniste
 * tulee `x-thread-id`-otsakkeesta.
 */
export const muodostaRaporttiFn = createServerFn({ method: "POST" })
  .middleware([userFnMiddleware])
  .handler(async () => {
    const request = getRequest();
    const threadId = GetThreadId(request);
    if (threadId === null) {
      logger.warn("muodostaRaporttiFn: invalid request", { hasThreadId: threadId !== null });
      return new Response(JSON.stringify({ error: "Invalid request" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    try {
      const req: z.input<typeof RaporttiRequest> = {};
      const res = await processingAppFetch(
        "/api/internal/raportti",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-thread-id": threadId,
            ...entraHeaders(request),
          },
          body: JSON.stringify(req),
        },
        240000,
      );
      if (!res.ok) {
        const status = res.status;
        const text = await res.text().catch(() => res.statusText);
        if (status >= 500) {
          logger.error("muodostaRaporttiFn upstream failure:", status, text);
        } else {
          logger.warn("muodostaRaporttiFn upstream returned non-ok:", status, text);
        }
        return new Response(JSON.stringify({ error: "Unexpected error" }), {
          status: status >= 500 ? 502 : 400,
          headers: NO_STORE,
        });
      }
      const json: RaporttiResponse = await res.json();
      const alkuperainenLang: Kieli = json.alkuperainenKieli;

      const buffersByLang = await renderRaporttiPdfs(json);

      // Kerää kaikki fallbackit yhteen lokimerkintään per raportti (ei erillistä
      // riviä joka kielelle), jotta loki pysyy luettavana. Kentät esitetään
      // ihmisluettavina niminä, ei sisäisinä polkuina.
      const puuttuvatKaannokset: Partial<Record<Kieli, string[]>> = {};
      for (const lang of KAIKKI_KIELET) {
        if (lang === alkuperainenLang) continue;
        const fallbackFields = collectFallbackFields(json, lang, alkuperainenLang);
        if (fallbackFields.length > 0) {
          puuttuvatKaannokset[lang] = fallbackFields;
        }
      }
      if (Object.keys(puuttuvatKaannokset).length > 0) {
        logger.info(
          "raportti.pdf.fallback: ePerusteet-käännös puuttui, käytettiin alkuperäiskieltä",
          {
            threadId,
            alkuperainenKieli: alkuperainenLang,
            puuttuvatKaannokset,
          },
        );
      }

      const pdfBase64 = pdfBuffersToBase64(buffersByLang);
      persistPdfs(request, pdfBase64);

      return new Response(JSON.stringify({ ...json, pdfBase64 }), {
        status: 200,
        headers: NO_STORE,
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const errorMessage = isTimeout
        ? "Raportin muodostus aikakatkaistiin. Yritä uudelleen."
        : "Unexpected error";
      logger.error("muodostaRaporttiFn failed:", (err as Error)?.message, { threadId, isTimeout });
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: isTimeout ? 504 : 500,
        headers: NO_STORE,
      });
    }
  });

async function fetchRaporttiMeta(headers: Record<string, string>): Promise<RaporttiMeta | null> {
  const res = await processingAppFetch("/api/internal/raportit/oma", { method: "GET", headers });
  if (res.status === 204) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`raportit/oma upstream ${res.status}: ${text}`);
  }
  return (await res.json()) as RaporttiMeta;
}

/**
 * Omat tiedot -näkymän tallennettu raportti **ilman** PDF:iä. PDF:t
 * haetaan tarvittaessa erikseen `getRaporttiPdfFn`:llä. `meta: true` palauttaa
 * pelkän metadatan kortille.
 */
export const getRaporttiOmaFn = createServerFn({ method: "GET" })
  .middleware([userFnMiddleware])
  .validator((input?: { meta?: boolean }) => input ?? {})
  .handler(async ({ data }) => {
    const headers = entraHeaders(getRequest());
    const metaOnly = data?.meta === true;
    try {
      const meta = await fetchRaporttiMeta(headers);
      if (!meta) {
        return new Response(JSON.stringify(null), { status: 200, headers: NO_STORE });
      }
      if (metaOnly) {
        const { raporttiData, ...light } = meta;
        return new Response(JSON.stringify(light), { status: 200, headers: NO_STORE });
      }
      return new Response(
        JSON.stringify({ ...meta.raporttiData, valmistunutAt: meta.valmistunutAt }),
        { status: 200, headers: NO_STORE },
      );
    } catch (e) {
      logger.error("getRaporttiOmaFn failed:", (e as Error)?.message);
      return new Response(JSON.stringify({ error: "Unexpected error" }), {
        status: 502,
        headers: NO_STORE,
      });
    }
  });

/**
 * Hae kirjautuneen käyttäjän tallennetun raportin PDF pyydetyllä kielellä.
 * Palauttaa raa'an `Response`:n (`application/pdf`); TanStack merkitsee
 * sen `x-tss-raw`-otsakkeella, joten client saa `Response`:n ja voi kutsua
 * `res.blob()`. PDF:ää ei renderöidä uudelleen, vaan luetaan tallennetusta
 * kieliversiosta.
 */
export const getRaporttiPdfFn = createServerFn({ method: "GET" })
  .middleware([userFnMiddleware])
  .validator((input?: { kieli?: string }) => input ?? {})
  .handler(async ({ data }) => {
    const headers = entraHeaders(getRequest());
    const kieli: Kieli | null = isKieli(data?.kieli) ? data.kieli : null;
    const upstreamPath = kieli
      ? `/api/internal/raportit/oma/pdf?kieli=${kieli}`
      : "/api/internal/raportit/oma/pdf";
    try {
      const res = await processingAppFetch(upstreamPath, { method: "GET", headers });
      if (!res.ok) {
        return new Response(JSON.stringify({ error: "Not found" }), {
          status: res.status === 404 ? 404 : 502,
          headers: NO_STORE,
        });
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      return new Response(bytes, {
        status: 200,
        headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" },
      });
    } catch (e) {
      logger.error("getRaporttiPdfFn failed:", (e as Error)?.message);
      return new Response(JSON.stringify({ error: "Unexpected error" }), {
        status: 502,
        headers: NO_STORE,
      });
    }
  });
