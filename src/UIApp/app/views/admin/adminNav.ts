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

import type { SvgIconComponent } from "@mui/icons-material";
import AccessibilityNewIcon from "@mui/icons-material/AccessibilityNew";
import BarChartIcon from "@mui/icons-material/BarChart";
import HistoryIcon from "@mui/icons-material/History";
import ManageSearchIcon from "@mui/icons-material/ManageSearch";
import PaletteIcon from "@mui/icons-material/Palette";
import PsychologyIcon from "@mui/icons-material/Psychology";
import SchoolIcon from "@mui/icons-material/School";
import VpnKeyIcon from "@mui/icons-material/VpnKey";

/**
 * Hallintapaneelin vasemman palkin navigaatio.
 * Järjestys vastaa suunnitelmaa. `labelKey` on i18next-käännösavain (literaali,
 * jotta `t()` säilyttää tyyppiturvallisuuden). `segment` on URL-segmentti
 * hallintaprefiksin alla.
 */
export const ADMIN_NAV = [
  { segment: "tutkinnot", labelKey: "admin.nav.tutkinnot", icon: SchoolIcon },
  // TODO: palauta kun järjestelmän asetukset -sivu on valmis
  // { segment: "asetukset", labelKey: "admin.nav.asetukset", icon: SettingsIcon },
  { segment: "llm", labelKey: "admin.nav.llm", icon: PsychologyIcon },
  { segment: "api-avaimet", labelKey: "admin.nav.apiAvaimet", icon: VpnKeyIcon },
  { segment: "teema", labelKey: "admin.nav.teema", icon: PaletteIcon },
  {
    segment: "saavutettavuusseloste",
    labelKey: "admin.nav.saavutettavuusseloste",
    icon: AccessibilityNewIcon,
  },
  { segment: "gdpr", labelKey: "admin.nav.gdpr", icon: ManageSearchIcon },
  { segment: "tilastot", labelKey: "admin.nav.tilastot", icon: BarChartIcon },
  { segment: "muutoshistoria", labelKey: "admin.nav.muutoshistoria", icon: HistoryIcon },
] as const;

export type AdminNavItem = (typeof ADMIN_NAV)[number] & { icon: SvgIconComponent };
