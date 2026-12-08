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

import type { LocalizedString, RaporttiData } from "@ostu/models";
import { Image, Page, Text, View } from "@react-pdf/renderer";
import type { Kaantaja } from "~/utils/ytoFormatter";
import { Header } from "./Header";
import { Legend } from "./Legend";
import type { PdfStyles } from "./PdfStyles";

export function PdfFirstPage({
  t,
  tutkintoNimi,
  osaamisalaNimi,
  osaamisalaEiValittu = false,
  tutkintonimike,
  data,
  logoSrc,
  styles,
  resolveLocalized,
}: {
  t: Kaantaja;
  tutkintoNimi: string;
  osaamisalaNimi?: string;
  /** Tutkinnolla on osaamisaloja, mutta osaamisalaa ei ole valittu. */
  osaamisalaEiValittu?: boolean;
  tutkintonimike?: string;
  data: RaporttiData;
  logoSrc?: string | null;
  styles: PdfStyles;
  resolveLocalized: (value: LocalizedString | null | undefined) => string;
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

        {osaamisalaNimi || osaamisalaEiValittu ? (
          <View>
            <Text>
              {t("raporttiPdf.header.osaamisala")}:{" "}
              {osaamisalaNimi || t("raporttiPdf.header.osaamisalaEiValittu")}
            </Text>
          </View>
        ) : null}

        {tutkintonimike ? (
          <View>
            <Text>
              {t("raporttiPdf.header.tutkintonimike")}: {tutkintonimike}
            </Text>
          </View>
        ) : null}

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>1. {t("raporttiPdf.sections.summary")}</Text>
        <View style={styles.bubble}>
          <Text>{resolveLocalized(data.yhteenveto)}</Text>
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

        <View style={{ marginTop: 10 }}>
          <Text style={styles.watermarkNote}>{t("raporttiPdf.aiNote")}</Text>
        </View>
      </View>
    </Page>
  );
}
