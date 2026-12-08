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

// PALVELINPUOLEN moduuli. Tämä tiedosto käyttää `node:async_hooks`-rajapintaa
// eikä sitä saa importata selainpuolen koodista. Sitä käyttävät vain Startin
// request-middleware (`app/start.ts`), SSR-stream-handler (`app/ssr/streamHandler`)
// sekä palvelinfunktiot/-reitit (server fns / server routes), joista TanStack
// karsii sen pois client-bundlesta.

import { AsyncLocalStorage } from "node:async_hooks";
import { createInstance, type i18n as I18nInstance } from "i18next";
import { initReactI18next } from "react-i18next";
import resources from "~/locales";

/** Pyyntökohtainen skooppi: CSP nonce + per-request i18next-instanssi. */
export type RequestScope = {
  nonce: string;
  i18n: I18nInstance;
};

const storage = new AsyncLocalStorage<RequestScope>();

/** Ajaa annetun funktion pyyntökohtaisessa skoopissa (ALS). */
export function runWithRequestScope<T>(scope: RequestScope, fn: () => T): T {
  return storage.run(scope, fn);
}

/** Palauttaa nykyisen pyynnön skoopin tai `undefined` (esim. käynnistysvaihe). */
export function getRequestScope(): RequestScope | undefined {
  return storage.getStore();
}

/**
 * Luo ja alustaa pyyntökohtaisen i18next-instanssin. Jokainen pyyntö saa oman
 * instanssin, jottei yhtäaikaisten käyttäjien kieli vuoda toiselle.
 */
export async function createRequestI18n(lng: string = "fi"): Promise<I18nInstance> {
  const instance = createInstance();
  await instance.use(initReactI18next).init({
    lng,
    fallbackLng: "fi",
    supportedLngs: ["fi", "sv", "en"],
    resources,
    interpolation: { escapeValue: false },
  });
  return instance;
}

/** Palauttaa nykyisen pyynnön i18next-instanssin (server). */
export function getRequestI18n(): I18nInstance | undefined {
  return storage.getStore()?.i18n;
}

/** Palauttaa nykyisen pyynnön CSP-noncen (server). */
export function getRequestNonce(): string | undefined {
  return storage.getStore()?.nonce;
}

/** Palauttaa nykyisen pyynnön aktiivisen kielen, oletus `fi`. */
export function getRequestLocale(): string {
  return storage.getStore()?.i18n.language ?? "fi";
}
