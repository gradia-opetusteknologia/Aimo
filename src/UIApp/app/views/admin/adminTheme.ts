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

import { createTheme } from "@mui/material/styles";
import { createAppTheme } from "~/theme";

/**
 * Hallintapaneelin **kiinteät** värit (M3 light blue).
 * Pääkäyttäjän käyttöliittymä käyttää samaa MUI-pohjaa kuin opiskelijan UI,
 * mutta värit on lukittu eikä niitä johdeta asiakkaan mukautetusta teemasta — näin
 * hallintapaneeli erottuu selvästi opiskelijan brändäyksestä.
 */
export const ADMIN_COLORS = {
  primary: "#415F91",
  onPrimary: "#FFFFFF",
  background: "#F6FAFE",
  surface: "#FFFFFF",
  sidebar: "#F0F4F8",
  onSurface: "#181C1F",
  onSurfaceVariant: "#41484D",
  secondaryContainer: "#D1E5F4",
  onSecondaryContainer: "#364955",
  outline: "#71787D",
  outlineVariant: "#C0C7CD",
  topBarBackground: "#FFFFFF",
  topBarText: "#181C1F",
} as const;

/**
 * Rakentaa hallintapaneelin teeman. Pohja seedataan kiinteällä sinisellä
 * (komponenttityylit, kuten painikkeet, käyttävät tätä), ja tarkat M3-roolit
 * yliajetaan Figman heksaarvoilla syvällä yhdistämisellä.
 */
export function createAdminTheme() {
  const base = createAppTheme({
    themeConfig: {
      topBarBackgroundColor: ADMIN_COLORS.primary,
      pageBackground: ADMIN_COLORS.background,
      primaryColor: ADMIN_COLORS.primary,
    },
  });
  return createTheme(base, {
    palette: {
      mode: "light",
      primary: { main: ADMIN_COLORS.primary, contrastText: ADMIN_COLORS.onPrimary },
      background: { default: ADMIN_COLORS.background, paper: ADMIN_COLORS.surface },
      text: { primary: ADMIN_COLORS.onSurface, secondary: ADMIN_COLORS.onSurfaceVariant },
      divider: ADMIN_COLORS.outline,
      secondaryContainer: ADMIN_COLORS.secondaryContainer,
      onSecondaryContainer: ADMIN_COLORS.onSecondaryContainer,
      outlineVariant: ADMIN_COLORS.outlineVariant,
      surfaceAlt: ADMIN_COLORS.sidebar,
    },
  });
}
