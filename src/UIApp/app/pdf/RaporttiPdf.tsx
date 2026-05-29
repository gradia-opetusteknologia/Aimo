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

import type { RaporttiData, RaporttiResponse } from "@ostu/models";
import type { DocumentProps } from "@react-pdf/renderer";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type React from "react";
import type { CustomThemeConfig } from "~/context";
import { AiempiOsaaminenSection } from "./components/AiempiOsaaminenSection";
import { Header, SecondaryHeader } from "./components/Header";
import { HorizontalLegend } from "./components/HorizontalLegend";
import { OsaaminenKohtaView } from "./components/OsaaminenKohtaView";
import { PdfFirstPage } from "./components/PdfFirstPage";
import { setPdfTheme } from "./components/PdfStyles";
import { registerPdfFonts } from "./fonts/registerFonts";

export function RaporttiDocument({
  response,
  t,
  lang,
  themeConfig,
}: {
  response: RaporttiResponse;
  t: (key: string, opt?: any) => string;
  lang: string;
  themeConfig?: CustomThemeConfig | null;
}): React.ReactElement<DocumentProps> {
  registerPdfFonts();
  const { styles } = setPdfTheme(themeConfig);
  const tutkintoNimi = response.tutkinto?.nimi ?? "";
  const tutkintoNimike = response.tutkinto?.tutkintoNimike ?? "";
  const tutkintoLaajuus = response.tutkinto?.laajuus;
  const tutkintoLaajuusYksikko = response.tutkinto?.laajuusYksikko ?? "osp";
  const raportti = response.raportti;
  if (typeof raportti === "string" || raportti == null) {
    const content = typeof raportti === "string" ? raportti : "Raporttia ei ole saatavilla.";
    return (
      <Document pdfVersion="1.7" language={lang}>
        <Page size="A4" style={styles.page} wrap>
          <Header t={t} styles={styles} />
          <Text style={styles.sectionTitle}>{t("raporttiPdf.title")}</Text>
          <Text>{content}</Text>
        </Page>
      </Document>
    );
  }
  const data = raportti as RaporttiData;
  const reportLogoSrc = themeConfig?.logo?.report;
  return (
    <Document pdfVersion="1.7" language={lang}>
      <PdfFirstPage
        t={t}
        tutkintoNimi={tutkintoNimi}
        data={data}
        logoSrc={reportLogoSrc}
        styles={styles}
      />

      <Page size="A4" style={styles.page} wrap>
        <SecondaryHeader
          tutkintoNimi={tutkintoNimi}
          t={t}
          logoSrc={reportLogoSrc}
          styles={styles}
        />
        <AiempiOsaaminenSection data={data.aiempiOsaaminen} t={t} styles={styles} />
      </Page>

      <Page size="A4" style={styles.page} wrap>
        <SecondaryHeader
          tutkintoNimi={tutkintoNimi}
          t={t}
          logoSrc={reportLogoSrc}
          styles={styles}
        />
        <Text style={styles.sectionTitle}>3. {t("raporttiPdf.sections.compared")}</Text>
        <HorizontalLegend t={t} styles={styles} />
        <View style={styles.divider} />
        <Text style={styles.smallTitle}>
          {tutkintoNimi.toUpperCase()} | {tutkintoLaajuus} {tutkintoLaajuusYksikko}
        </Text>

        {data.osaaminenSuhteessaTutkintoon.rakenne ? (
          <OsaaminenKohtaView
            node={data.osaaminenSuhteessaTutkintoon.rakenne}
            styles={styles}
            t={t}
          />
        ) : (
          <Text>{t("raporttiPdf.structureMissing")}</Text>
        )}
      </Page>
    </Document>
  );
}
