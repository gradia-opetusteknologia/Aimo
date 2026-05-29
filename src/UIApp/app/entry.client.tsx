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
import i18next from "i18next";
import Fetch from "i18next-fetch-backend";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { HydratedRouter } from "react-router/dom";

async function main() {
  const nonceElement = document.querySelector('meta[name="csp-nonce"]') as HTMLMetaElement | null;
  const nonce = nonceElement?.content ?? undefined;
  if (nonce) {
    (window as any).__cspNonce = nonce;
  }
  const initialLng =
    document.documentElement.lang && document.documentElement.lang.trim()
      ? document.documentElement.lang.trim()
      : "fi";
  try {
    await i18next
      .use(initReactI18next)
      .use(Fetch)
      .init({
        lng: initialLng,
        fallbackLng: "fi",
        backend: { loadPath: "/api/locales/{{lng}}/{{ns}}" },
        showSupportNotice: false,
      });
  } catch (err) {
    console.error("[OSTU] i18next init failed, hydrating without translations:", err);
    if (!i18next.isInitialized) {
      await i18next.use(initReactI18next).init({
        lng: initialLng,
        fallbackLng: "fi",
        resources: {},
        showSupportNotice: false,
      });
    }
  }
  startTransition(() => {
    hydrateRoot(
      document,
      <I18nextProvider i18n={i18next}>
        <StrictMode>
          <HydratedRouter />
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
