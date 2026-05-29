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

import type { RaporttiData } from "@ostu/models";
import { Image, Page, Text, View } from "@react-pdf/renderer";
import { Header } from "./Header";
import { Legend } from "./Legend";
import type { PdfStyles } from "./PdfStyles";

export function PdfFirstPage({
  t,
  tutkintoNimi,
  data,
  logoSrc,
  styles,
}: {
  t: (k: string, o?: any) => string;
  tutkintoNimi: string;
  data: RaporttiData;
  logoSrc?: string | null;
  styles: PdfStyles;
}) {
  return (
    <Page size="A4" style={styles.page} wrap>
      <View style={styles.pageContent}>
        <Header t={t} styles={styles} />

        <View style={styles.divider} />

        {logoSrc ? (
          <View style={{ marginBottom: 6, flexDirection: "row", alignItems: "center" }}>
            <Text>{t("raporttiPdf.first.org")}:</Text>
            <Image src={logoSrc} style={{ height: 14, marginLeft: 6, marginTop: -3 }} />
          </View>
        ) : null}

        <View>
          <Text>
            {t("raporttiPdf.header.degree")}: {tutkintoNimi}
          </Text>
        </View>

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>1. {t("raporttiPdf.sections.summary")}</Text>
        <View style={styles.bubble}>
          <Text>{data.yhteenveto}</Text>
        </View>

        <View style={{ height: 12 }} />
        <View>
          <Legend
            tasot={data.osaaminenSuhteessaTutkintoon.tasot}
            lukumaarat={data.osaaminenSuhteessaTutkintoon.lukumaarat}
            t={t}
            styles={styles}
          />
        </View>
      </View>

      <View style={styles.pageFooter}>
        <View style={styles.divider} />

        <View>
          <Text style={styles.footerNote}>{t("raporttiPdf.disclaimer")}</Text>
        </View>

        <View style={{ marginTop: 10, marginBottom: 24 }}>
          <Text style={styles.watermarkNote}>{t("raporttiPdf.aiNote")}</Text>
        </View>
      </View>
    </Page>
  );
}
