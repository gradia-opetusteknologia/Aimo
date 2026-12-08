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

import { CacheProvider } from "@emotion/react";
import { logger } from "@ostu/utils";
import { RouterProvider } from "@tanstack/react-router";
import {
  createSsrStreamResponse,
  defineHandlerCallback,
  renderRouterToStream,
} from "@tanstack/react-router/ssr/server";
import { I18nextProvider } from "react-i18next";
import { CspProvider } from "~/csp";
import { createEmotionCache } from "~/emotion";
import { createRequestI18n, getRequestI18n, getRequestNonce } from "~/i18n/requestI18n";

const isDev = process.env.NODE_ENV === "development";

/**
 * Rakentaa tiukan CSP-otsakkeen. Kehityksessä sallitaan `unsafe-inline/eval`
 * Viten HMR:lle; tuotannossa skripteille käytetään noncea + `strict-dynamic`.
 *
 * Tyylit sallitaan `unsafe-inline` (MUI/Emotion injektoi <style>-tageja
 * ajonaikaisesti myös client-navigoinnissa). Nonce-pohjaista `style-src`:ää
 * KOKEILTIIN, mutta se estää Emotionin clientillä lisäämät tyylit (SPA-
 * navigoinnissa injektoidut <style>-elementit eivät saa pyyntökohtaista
 * noncea) → koko UI rikkoutuu. Riski (CSS-injektio) on huomattavasti pienempi
 * kuin skripti-injektiossa, joten `unsafe-inline` on tietoinen kompromissi.
 */
function buildCsp(nonce: string | undefined): string {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "object-src 'none'",
    isDev || !nonce
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:"
      : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    isDev ? "worker-src 'self' blob:" : undefined,
    isDev ? "child-src 'self' blob:" : undefined,
    isDev ? "connect-src 'self' ws: http:" : "connect-src 'self'",
  ]
    .filter(Boolean)
    .join("; ");
}

/**
 * Lisää `nonce`-attribuutin kaikkiin `<script>`-tageihin, joilla sitä ei vielä
 * ole. TanStack/React injektoivat hydraatio- ja moduuliskriptejä, joille ei ole
 * natiivia nonce-tukea; tiukka `script-src 'nonce-...'` estäisi ne ilman tätä.
 * Streamaus-turvallinen: pidätetään mahdollisesti kesken jäänyt tagi viimeisestä
 * `<`-merkistä lähtien seuraavaan chunkkiin.
 */
function injectNonceIntoScripts(
  source: ReadableStream<Uint8Array>,
  nonce: string,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const scriptRe = /<script(?![^>]*\snonce=)(?=[\s>])/gi;
  let buffer = "";

  const process = (chunk: string): string => chunk.replace(scriptRe, `<script nonce="${nonce}"`);

  return source.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        // Etsi turvallinen leikkauskohta: viimeinen '<' voi aloittaa kesken
        // jääneen tagin. Kaikki sitä ennen on prosessoitavissa täydellisesti.
        const lastLt = buffer.lastIndexOf("<");
        const safe = lastLt === -1 ? buffer : buffer.slice(0, lastLt);
        const rest = lastLt === -1 ? "" : buffer.slice(lastLt);
        if (safe) controller.enqueue(encoder.encode(process(safe)));
        buffer = rest;
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer) controller.enqueue(encoder.encode(process(buffer)));
      },
    }),
  );
}

export default defineHandlerCallback(async ({ request, router, responseHeaders }) => {
  const nonce = getRequestNonce();
  const i18n = getRequestI18n() ?? (await createRequestI18n("fi"));

  // Välitä nonce Reactin streamerille (bootstrap-skriptit) ja aseta CSP-otsake.
  if (nonce) {
    router.options.ssr = { ...(router.options.ssr ?? {}), nonce };
  }
  responseHeaders.set("Content-Security-Policy", buildCsp(nonce));

  let ssr: Awaited<ReturnType<typeof renderRouterToStream>>;
  try {
    ssr = await renderRouterToStream({
      request,
      router,
      responseHeaders,
      children: (
        <I18nextProvider i18n={i18n}>
          <CspProvider nonce={nonce ?? null}>
            <CacheProvider value={createEmotionCache(nonce)}>
              <RouterProvider router={router} />
            </CacheProvider>
          </CspProvider>
        </I18nextProvider>
      ),
    });
  } catch (err) {
    logger.error("SSR render failed", err);
    throw err;
  }

  // Tuotannossa skripteille vaaditaan nonce (strict CSP). Kehityksessä CSP
  // sallii unsafe-inline, joten injektiota ei tarvita. Uusi body lukee yhä
  // alkuperäistä streamia, joten routerin cleanup saa ajaa vasta pyynnön
  // päätyttyä: `replaceSsrResponse` ajaisi sen heti ja katkaisisi streamin.
  const response = ssr.response;
  if (!isDev && nonce && response.body) {
    const injected = new Response(injectNonceIntoScripts(response.body, nonce), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
    return createSsrStreamResponse(router, injected);
  }
  return ssr;
});
