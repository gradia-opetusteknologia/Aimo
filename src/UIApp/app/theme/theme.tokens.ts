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

export type MaterialBuilderScheme = {
  primary: string;
  surfaceTint: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  background: string;
  onBackground: string;
  surface: string;
  onSurface: string;
  surfaceVariant: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  shadow: string;
  scrim: string;
  inverseSurface: string;
  inverseOnSurface: string;
  inversePrimary: string;
  primaryFixed: string;
  onPrimaryFixed: string;
  primaryFixedDim: string;
  onPrimaryFixedVariant: string;
  secondaryFixed: string;
  onSecondaryFixed: string;
  secondaryFixedDim: string;
  onSecondaryFixedVariant: string;
  tertiaryFixed: string;
  onTertiaryFixed: string;
  tertiaryFixedDim: string;
  onTertiaryFixedVariant: string;
  surfaceDim: string;
  surfaceBright: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
};
export type MaterialBuilderExport = {
  description: string;
  seed: string;
  coreColors: {
    primary: string;
  };
  extendedColors: unknown[];
  schemes: {
    default: MaterialBuilderScheme;
    [key: string]: MaterialBuilderScheme;
  };
};
export const defaultThemeTokens: MaterialBuilderExport = {
  description: "Default theme",
  seed: "#00668A",
  coreColors: { primary: "#00668A" },
  extendedColors: [],
  schemes: {
    default: {
      primary: "#1B6585",
      surfaceTint: "#1B6585",
      onPrimary: "#FFFFFF",
      primaryContainer: "#C3E8FF",
      onPrimaryContainer: "#004C68",
      secondary: "#4E616D",
      onSecondary: "#FFFFFF",
      secondaryContainer: "#D1E5F4",
      onSecondaryContainer: "#364955",
      tertiary: "#605A7D",
      onTertiary: "#FFFFFF",
      tertiaryContainer: "#E6DEFF",
      onTertiaryContainer: "#484264",
      error: "#BA1A1A",
      onError: "#FFFFFF",
      errorContainer: "#FFDAD6",
      onErrorContainer: "#93000A",
      background: "#FFFFFF",
      onBackground: "#181C1F",
      surface: "#F6FAFE",
      onSurface: "#181C1F",
      surfaceVariant: "#DCE3E9",
      onSurfaceVariant: "#41484D",
      outline: "#71787D",
      outlineVariant: "#C0C7CD",
      shadow: "#000000",
      scrim: "#000000",
      inverseSurface: "#2C3134",
      inverseOnSurface: "#EDF1F5",
      inversePrimary: "#8FCEF3",
      primaryFixed: "#C3E8FF",
      onPrimaryFixed: "#001E2C",
      primaryFixedDim: "#8FCEF3",
      onPrimaryFixedVariant: "#004C68",
      secondaryFixed: "#D1E5F4",
      onSecondaryFixed: "#0A1E28",
      secondaryFixedDim: "#B5C9D7",
      onSecondaryFixedVariant: "#364955",
      tertiaryFixed: "#E6DEFF",
      onTertiaryFixed: "#1C1736",
      tertiaryFixedDim: "#CAC1EA",
      onTertiaryFixedVariant: "#484264",
      surfaceDim: "#D6DADF",
      surfaceBright: "#F6FAFE",
      surfaceContainerLowest: "#FFFFFF",
      surfaceContainerLow: "#F0F4F8",
      surfaceContainer: "#EAEEF2",
      surfaceContainerHigh: "#E5E9ED",
      surfaceContainerHighest: "#DFE3E7",
    },
  },
};
const MAIN_DOT_COLOR = defaultThemeTokens.schemes.default.primary;
export const OSTU_INVARIANT_COLORS = {
  osaamista: MAIN_DOT_COLOR,
  jonkinVerran: MAIN_DOT_COLOR,
  eiTunnistettu: MAIN_DOT_COLOR,
} as const;
export const OSTU_DOT_GEOMETRY = {
  width: 30,
  height: 15,
  radius: 6.5,
  leftCx: 7.5,
  rightCx: 22.5,
  cy: 7.5,
} as const;
