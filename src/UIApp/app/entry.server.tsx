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

import { randomBytes } from "node:crypto";
import { PassThrough } from "node:stream";
import { CacheProvider } from "@emotion/react";
import { logger } from "@ostu/utils";
import { createReadableStreamFromReadable } from "@react-router/node";
import { isbot } from "isbot";
import type { RenderToPipeableStreamOptions } from "react-dom/server";
import { renderToPipeableStream } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import type { EntryContext, RouterContextProvider } from "react-router";
import { ServerRouter } from "react-router";
import { cspNonceContext } from "~/context";
import { CspProvider } from "./csp";
import { createEmotionCache } from "./emotion";
import { getInstance } from "./middleware/i18next";

export const streamTimeout = 5000;

/**
 * SSR-sisääntulopiste, joka renderöi React Router -sovelluksen HTML-streaminä.
 *
 * Funktio rakentaa CSP-otsakkeet, välittää nonce-arvon Emotionille ja
 * React Routerille sekä valitsee botti-/SPA-pyynnöille `onAllReady`-polun,
 * jotta koko dokumentti voidaan palauttaa kerralla. Tavallisille selaimille
 * käytetään `onShellReady`-polkua nopeamman ensimmäisen vastauksen vuoksi.
 *
 * Paluuarvona on `Promise<Response>`, koska varsinainen `Response` voidaan
 * muodostaa vasta kun Reactin renderöintiputki on valmis aloittamaan streamin.
 *
 * @param request Alkuperäinen HTTP-pyyntö
 * @param responseStatusCode Tähän mennessä päätelty HTTP-status
 * @param responseHeaders Vastaukseen kertyneet otsakkeet, joita täydennetään tässä
 * @param entryContext React Routerin SSR-konteksti
 * @param routerContext Reittikonteksti, josta luetaan mm. CSP nonce ja i18n-instanssi
 * @returns Promise streamaavasta HTML-responsesta
 */
export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  entryContext: EntryContext,
  routerContext: RouterContextProvider,
) {
  return new Promise((resolve, reject) => {
    let shellRendered = false;
    const userAgent = request.headers.get("user-agent");
    const readyOption: keyof RenderToPipeableStreamOptions =
      (userAgent && isbot(userAgent)) || entryContext.isSpaMode ? "onAllReady" : "onShellReady";
    const isDev = process.env.NODE_ENV === "development";
    let nonce: string | undefined;
    try {
      const fromContext = routerContext.get(cspNonceContext);
      if (typeof fromContext === "string" && fromContext.length > 0) {
        nonce = fromContext;
      }
    } catch {}
    if (!nonce) {
      nonce = randomBytes(16).toString("base64");
    }
    const csp = [
      "default-src 'self'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "object-src 'none'",
      isDev
        ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:"
        : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
      isDev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
      "style-src-attr 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      isDev ? "worker-src 'self' blob:" : undefined,
      isDev ? "child-src 'self' blob:" : undefined,
      isDev ? "connect-src 'self' ws: http:" : "connect-src 'self'",
    ]
      .filter(Boolean)
      .join("; ");
    responseHeaders.set("Content-Security-Policy", csp);
    const { pipe, abort } = renderToPipeableStream(
      <I18nextProvider i18n={getInstance(routerContext)}>
        <CspProvider nonce={nonce}>
          <CacheProvider value={createEmotionCache(nonce)}>
            <ServerRouter context={entryContext} url={request.url} nonce={nonce} />
          </CacheProvider>
        </CspProvider>
      </I18nextProvider>,
      {
        nonce,
        [readyOption]() {
          shellRendered = true;
          const body = new PassThrough();
          const stream = createReadableStreamFromReadable(body);
          responseHeaders.set("Content-Type", "text/html");
          resolve(
            new Response(stream, {
              headers: (() => {
                try {
                  responseHeaders.set("Cache-Control", "no-store");
                } catch {}
                return responseHeaders;
              })(),
              status: responseStatusCode,
            }),
          );
          pipe(body);
        },
        onShellError(error: unknown) {
          reject(error);
        },
        onError(error: unknown) {
          responseStatusCode = 500;
          if (shellRendered) logger.error(error);
        },
      },
    );
    setTimeout(abort, streamTimeout + 1000);
  });
}
