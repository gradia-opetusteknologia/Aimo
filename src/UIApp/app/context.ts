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

// Aiemmin tässä määriteltiin React Routerin `RouterContextProvider`-kontekstit
// (csp nonce, teema, saavutettavuusseloste). TanStack Startissa nämä kulkevat
// pyyntökohtaisen ALS-skoopin (csp nonce, ks. `app/i18n/requestI18n.ts`) ja
// juuriloaderin (teema/saavutettavuusseloste) kautta. Tähän jää vain jaetut
// tyypit, joita näkymät/PDF käyttävät.

export type CustomThemeConfig = {
  primaryColor?: string;
  topBarBackgroundColor?: string;
  topBarTextColor?: string;
  pageBackground?: string;
  logo?: {
    topbar?: string;
    report?: string;
    favicon?: string;
  };
};

export type AccessibilityStatementData = Record<string, string>;
