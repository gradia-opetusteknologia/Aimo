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

import type { i18n as I18nInstance } from "i18next";
import en from "./en/admin";
import fi from "./fi/admin";
import sv from "./sv/admin";

// Hallintapaneelin käännökset kielittäin. Tätä modulia importataan VAIN
// hallinta-URL:n alta (routes/admin/_layout.tsx), joten admin-stringit päätyvät
// admin-chunkkiin eivätkä opiskelijan alkulatauksen entry.client-bundleen.
const adminResources = { fi, sv, en } as const;

// Estää saman instanssin turhan uudelleenrekisteröinnin. WeakSet toimii sekä
// palvelimen per-request-instansseille että selaimen i18next-singletonille.
const augmented = new WeakSet<I18nInstance>();

/**
 * Liittää hallintapaneelin käännökset olemassa olevaan `translation`-namespaceen
 * `admin`-avaimen alle (hallinnan käännökset pidetään erillään opiskelijan bundlesta).
 *
 * Kutsutaan hallintapuun layoutista sekä SSR-loaderissa (per-request-instanssi)
 * että selainpuolen renderöinnissä (i18next-singleton), jotta SSR ja hydraus
 * näkevät samat merkkijonot eikä synny hydraatio-mismatchia. Idempotentti
 * instanssia kohden, joten toistuvat kutsut ovat halpoja.
 */
export function ensureAdminTranslations(i18n: I18nInstance): void {
  if (augmented.has(i18n)) return;
  for (const [lng, resources] of Object.entries(adminResources)) {
    // deep=true: yhdistä olemassa olevaan translation-bundleen.
    // overwrite=false: ei ylikirjoiteta opiskelijan avaimia.
    i18n.addResourceBundle(lng, "translation", { admin: resources }, true, false);
  }
  augmented.add(i18n);
}
