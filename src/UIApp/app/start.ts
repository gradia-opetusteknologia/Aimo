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
import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { serverFnPyyntoPortti } from "./auth/serverFnAuth";
import { createRequestI18n, runWithRequestScope } from "./i18n/requestI18n";

/**
 * CSRF-suojaus server-funktioille (eri akseli kuin roolitus). Eväste-pohjaisen
 * Easy Authin takana cross-site-pyyntö kantaisi evästeen ja menisi roolituksen
 * läpi, joten server-funktioiden (RPC) tilamuutokset on suojattava erikseen.
 *
 * Validointi (asennettu versio): ensisijaisesti `Sec-Fetch-Site` (proxy-turvallinen),
 * sitten `Origin`, sitten `Referer`; ilman mitään näistä pyyntö estetään
 * (fail-closed). Suodatin rajaa tarkistuksen vain server-funktioihin — tavalliset
 * HTML/SSR-pyynnöt ja jäljelle jäävät HTTP-reitit eivät kärsi tästä.
 */
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

/**
 * Pyyntökohtainen skooppi (ALS): generoidaan CSP nonce ja luodaan per-request
 * i18next-instanssi. Loaderit/SSR-render lukevat nämä ALS:stä (ks.
 * `app/i18n/requestI18n.ts` + `app/ssr/streamHandler.tsx`). Tämä takaa, ettei
 * yhtäaikaisten käyttäjien UI-kieli tai nonce vuoda toisille.
 */
const requestScopeMiddleware = createMiddleware().server(async ({ next }) => {
  const nonce = randomBytes(16).toString("base64");
  const i18n = await createRequestI18n("fi");
  return runWithRequestScope({ nonce, i18n }, () => next());
});

/**
 * Server-funktiokutsut: 401 ennen kuin Start purkaa kutsun ja 400 purkuvirheelle
 * (ks. `serverFnPyyntoPortti`). Viimeisenä, jotta `next()` on Startin käsittelijä.
 */
const serverFnPorttiMiddleware = createMiddleware().server(({ request, handlerType, next }) =>
  handlerType === "serverFn" ? serverFnPyyntoPortti(request, next) : next(),
);

// Pyyntölogitus tehdään keskitetysti Hono-entryssä (`app/server.ts`), joka
// purkaa `/_serverFn/<base64>`-tunnisteen luettavaksi ja lisää statuskoodin.
// Erillinen Start-middleware tuottaisi vain purkamattoman duplikaattirivin.

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, requestScopeMiddleware, serverFnPorttiMiddleware],
}));
