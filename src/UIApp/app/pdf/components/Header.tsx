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

import { Image, Text, View } from "@react-pdf/renderer";
import type { PdfStyles } from "./PdfStyles";

export function Header({
  t,
  styles,
}: {
  t: (key: string, opt?: any) => string;
  styles: PdfStyles;
}) {
  return (
    <View style={styles.headerBlock}>
      <Text style={styles.headerTitle}>Aimo</Text>
      <Text style={styles.headerSubtitle}>{t("raporttiPdf.header.subtitle")}</Text>
    </View>
  );
}
export function SecondaryHeader({
  tutkintoNimi,
  t,
  logoSrc,
  styles,
}: {
  tutkintoNimi: string;
  t: (key: string, opt?: any) => string;
  logoSrc?: string | null;
  styles: PdfStyles;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 12,
      }}
    >
      <Text style={styles.smallMuted}>Aimo | {tutkintoNimi}</Text>
      {logoSrc ? <Image src={logoSrc} style={{ height: 24 }} /> : null}
    </View>
  );
}
