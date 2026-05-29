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

import { StyleSheet } from "@react-pdf/renderer";
import type { CustomThemeConfig } from "~/context";
import { resolveThemeScheme } from "~/theme";

function isHexColor(v: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
}
export type PdfThemeColors = {
  pageBackground: string;
  bubbleBackground: string;
  border: string;
  dotFilled: string;
  dotOutline: string;
};
export type PdfStyles = ReturnType<typeof StyleSheet.create>;
export const DOT_WIDTH_PDF = 24;
export const DOT_HEIGHT_PDF = 12;
export const DOT_RADIUS_PDF = 5;
export const LEFT_DOT_CX_PDF = 6;
export const RIGHT_DOT_CX_PDF = 18;
export const DOT_CY_PDF = 6;
function buildPdfTheme(themeConfig?: CustomThemeConfig | null): {
  styles: PdfStyles;
  colors: PdfThemeColors;
} {
  const scheme = resolveThemeScheme({ themeConfig });
  const dotFilled =
    themeConfig?.topBarBackgroundColor && isHexColor(themeConfig.topBarBackgroundColor)
      ? themeConfig.topBarBackgroundColor
      : scheme.primary;
  const colors: PdfThemeColors = {
    pageBackground: "#FFFFFF",
    bubbleBackground: "#FEFEFE",
    border: "#E0E0E0",
    dotFilled,
    dotOutline: "#FFFFFF",
  };
  const styles = StyleSheet.create({
    page: {
      paddingTop: 36,
      paddingBottom: 40,
      paddingHorizontal: 44,
      fontSize: 12,
      lineHeight: 1.5,
      fontFamily: "Roboto",
      fontWeight: "normal",
      color: "#1A1A1C",
      backgroundColor: colors.pageBackground,
    },
    pageContent: {
      flex: 1,
      flexDirection: "column",
    },
    pageFooter: {
      marginTop: 12,
    },
    headerTitle: {
      fontSize: 30,
      fontWeight: "bold",
      marginBottom: 18,
    },
    headerBlock: {
      flexDirection: "column",
      marginBottom: 6,
      gap: 12,
    },
    headerSubtitle: {
      fontSize: 11,
      lineHeight: 1.3,
      marginBottom: 12,
    },
    smallMuted: {
      fontSize: 10,
      color: "#666666",
    },
    sectionTitle: {
      fontSize: 18,
      marginTop: 22,
      marginBottom: 16,
      fontWeight: "bold",
    },
    smallTitle: {
      fontSize: 14,
      marginTop: 2,
      marginBottom: 8,
      fontWeight: "bold",
    },
    divider: {
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      marginTop: 12,
      marginBottom: 12,
    },
    bubble: {
      padding: 12,
      backgroundColor: colors.bubbleBackground,
      borderRadius: 12,
      borderColor: colors.border,
      borderWidth: 1,
      borderStyle: "solid",
    },
    row: { flexDirection: "row", alignItems: "center" },
    justifyBetween: { flexDirection: "row", justifyContent: "space-between" },
    dotLegendRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: "#E0E0E0",
      borderBottomStyle: "solid",
    },
    dotLegendRowLast: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 6,
    },
    dotLegendItem: { flexDirection: "row", alignItems: "center" },
    footerNote: { fontSize: 9, color: "#666666", lineHeight: 1.4 },
    watermarkNote: { fontSize: 9, color: "#666666", lineHeight: 1.4 },
  });
  return { styles, colors };
}
let currentPdfTheme: {
  styles: PdfStyles;
  colors: PdfThemeColors;
} | null = null;
export function setPdfTheme(themeConfig?: CustomThemeConfig | null) {
  currentPdfTheme = buildPdfTheme(themeConfig);
  return currentPdfTheme;
}
export function getPdfTheme() {
  return currentPdfTheme ?? buildPdfTheme(null);
}
export function createPdfTheme(themeConfig?: CustomThemeConfig | null) {
  return buildPdfTheme(themeConfig);
}
export const styles = buildPdfTheme(null).styles;
