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

import { logger } from "@ostu/utils";
import { StartClient } from "@tanstack/react-start/client";
import i18next from "i18next";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { I18nextProvider, initReactI18next } from "react-i18next";
import resources from "~/locales";

async function main() {
  // CSP nonce: SSR upotti sen <meta>-tagiin tuotannossa; tallennetaan globaaliin
  // jotta Emotion-cache (client) ja mahdolliset myöhemmät skriptit löytävät sen.
  const nonceElement = document.querySelector('meta[name="csp-nonce"]') as HTMLMetaElement | null;
  const nonce = nonceElement?.content ?? undefined;
  if (nonce) {
    (window as unknown as { __cspNonce?: string }).__cspNonce = nonce;
  }
  // UI-kielen ainoa lähde on SSR:n asettama <html lang>. Selaimen i18next-
  // singleton alustetaan samalla kielellä, jotta SSR ja hydraus renderöivät
  // saman sisällön ilman välähdystä (admin-käännökset liitetään myöhemmin
  // hallinta-URL:n alla, ks. locales/admin.ts).
  const initialLng = document.documentElement.lang?.trim()
    ? document.documentElement.lang.trim()
    : "fi";
  try {
    await i18next.use(initReactI18next).init({
      lng: initialLng,
      fallbackLng: "fi",
      supportedLngs: ["fi", "sv", "en"],
      resources,
      interpolation: { escapeValue: false },
    });
  } catch (err) {
    console.error("[OSTU] i18next init failed, hydrating without translations:", err);
    if (!i18next.isInitialized) {
      await i18next.use(initReactI18next).init({
        lng: initialLng,
        fallbackLng: "fi",
        resources: {},
      });
    }
  }
  startTransition(() => {
    hydrateRoot(
      document,
      <I18nextProvider i18n={i18next}>
        <StrictMode>
          <StartClient />
        </StrictMode>
      </I18nextProvider>,
    );
  });
}

main().catch((error) => {
  console.error("[OSTU] Client hydration failed:", error);
  try {
    logger.error(error);
  } catch {}
});
