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

import { Kieli, type RaporttiRequest, type RaporttiResponse } from "@ostu/models";
import { logger } from "@ostu/utils";
import { renderToBuffer } from "@react-pdf/renderer";
import type { LoaderFunctionArgs, RouterContextProvider } from "react-router";
import type { z } from "zod";
import { processingAppFetch } from "~/api/fetchUtils";
import { GetThreadId } from "~/auth/authUtils";
import { type CustomThemeConfig, ostuBotThemeConfigContext } from "~/context";
import { getInstance } from "~/middleware/i18next";
import { RaporttiDocument } from "~/pdf/RaporttiPdf";

/**
 * Lähettää juuri muodostetun PDF:n taustalla ProcessingAppiin talteen.
 *
 * Tallennus käynnistetään "fire-and-forget" -mallilla: mahdollinen virhe
 * kirjataan lokiin, mutta se ei estä käyttäjälle palautettavaa HTTP-vastausta.
 *
 * @param threadId Haastattelun tunniste, jonka alle PDF liitetään
 * @param buffer Muodostettu PDF-binaari
 */
function persistPdf(threadId: string, buffer: Buffer) {
  logger.info(`[${threadId}] Tallennetaan raportti-PDF (${buffer.byteLength} tavua)`);
  processingAppFetch("/api/internal/tallennaRaporttiPdf", {
    method: "POST",
    headers: {
      "Content-Type": "application/pdf",
      "x-thread-id": threadId,
    },
    body: new Uint8Array(buffer),
  })
    .then((res) => {
      if (!res.ok) {
        res
          .text()
          .then((text) =>
            logger.error(`[${threadId}] persistPdf responded ${res.status}: ${text}`),
          );
      }
    })
    .catch((e) => {
      logger.error(`[${threadId}] persistPdf fetch failed`, e);
    });
}
/**
 * Muodostaa käyttäjän raportin joko PDF:nä tai JSON-vastauksena.
 *
 * Reitti hakee varsinaisen raporttidatan ProcessingAppista, vaihtaa tarvittaessa
 * i18n-kielen pyynnön `x-ostu-locale`-otsakkeen perusteella, renderöi PDF:n
 * React PDF:llä ja palauttaa:
 * - PDF-binaarin, jos `Accept` ei pyydä JSONia
 * - JSON-vastauksen, jossa on mukana `pdfBase64`, jos `Accept` sisältää
 *   `application/json`
 *
 * Samalla muodostettu PDF yritetään tallentaa taustalla ProcessingAppiin ilman,
 * että tallennuksen onnistuminen vaikuttaa asiakkaalle lähtevään vastaukseen.
 *
 * @param request Alkuperäinen HTTP-pyyntö
 * @param context React Routerin palvelinkonteksti, josta luetaan teema ja i18n
 * @returns JSON- tai PDF-muotoinen `Response`
 */
export async function action({ request, context }: LoaderFunctionArgs) {
  const threadId = GetThreadId(request);
  if (threadId === null) {
    logger.warn("raportti.action: invalid request", {
      hasThreadId: threadId !== null,
    });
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
        },
        body: JSON.stringify(req),
      },
      180000,
    );
    if (!res.ok) {
      const status = res.status;
      const text = await res.text().catch(() => res.statusText);
      if (status >= 500) {
        logger.error("raportti.action upstream failure:", status, text);
      } else {
        logger.warn("raportti.action upstream returned non-ok:", status, text);
      }
      return new Response(JSON.stringify({ error: "Unexpected error" }), {
        status: status >= 500 ? 502 : 400,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    const json: RaporttiResponse = await res.json();
    let themeConfig: CustomThemeConfig | null = null;
    try {
      const ctx = context as unknown as RouterContextProvider;
      const themeVal = ctx?.get?.(ostuBotThemeConfigContext);
      if (themeVal && typeof themeVal === "object") {
        themeConfig = themeVal as CustomThemeConfig;
      }
    } catch {}
    const i18n = getInstance(context as any);
    const headerLocale = request.headers.get("x-ostu-locale");
    const parsedLocale = Kieli.safeParse(headerLocale);
    if (parsedLocale.success) {
      try {
        await i18n.changeLanguage(parsedLocale.data as any);
      } catch {}
    }
    const t = (key: string, opt?: any) => i18n.t(key as any, opt as any) as string;
    const lang = i18n.language;
    const accept = request.headers.get("Accept") || "";
    const element = RaporttiDocument({ response: json, t, lang, themeConfig });
    const buffer = await renderToBuffer(element);
    persistPdf(threadId, buffer);
    if (accept.includes("application/json")) {
      const pdfBase64 = buffer.toString("base64");
      return new Response(JSON.stringify({ ...json, pdfBase64 }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    const filename = `ostu-raportti-${json.tutkinto?.id || ""}.pdf`;
    const headers = new Headers({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "no-store",
    });
    const uint8 = new Uint8Array(buffer.length);
    uint8.set(buffer);
    return new Response(uint8, { status: 200, headers });
  } catch (err: any) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    const errorMessage = isTimeout
      ? "Raportin muodostus aikakatkaistiin. Yritä uudelleen."
      : "Unexpected error";
    logger.error("raportti.action failed:", err?.message, { threadId, isTimeout });
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: isTimeout ? 504 : 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
}
