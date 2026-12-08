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

import type { Kieli, LocalizedString, RaporttiData, RaporttiResponse } from "@ostu/models";
import { resolveLocalizedString } from "@ostu/models";
import type { DocumentProps } from "@react-pdf/renderer";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type React from "react";
import type { CustomThemeConfig } from "~/context";
import type { Kaantaja } from "~/utils/ytoFormatter";
import { AiempiOsaaminenSection } from "./components/AiempiOsaaminenSection";
import { Header, SecondaryHeader } from "./components/Header";
import { HorizontalLegend } from "./components/HorizontalLegend";
import { OsaaminenKohtaView } from "./components/OsaaminenKohtaView";
import { PdfFirstPage } from "./components/PdfFirstPage";
import { setPdfTheme } from "./components/PdfStyles";
import { YtoHuomautus } from "./components/YtoHuomautus";
import { registerPdfFonts } from "./fonts/registerFonts";

/**
 * Apuri, joka kapseloi lokalisoitujen tekstien fallback-järjestyksen yhteen
 * funktioon koko PDF-renderöinnin ajaksi: pyydetty PDF-kieli → raportin alkuperäinen
 * kieli → suomi. Tämä funktio annetaan propsina alikomponenteille (esim.
 * `OsaaminenKohtaView`), jolloin LocalizedString-arvojen resolvointi on
 * johdonmukaisesti samanlaista koko dokumentissa.
 */
export type LocalizedResolver = (value: LocalizedString | null | undefined) => string;

function createResolver(pdfLang: Kieli, alkuperainenLang: Kieli): LocalizedResolver {
  return (value) => resolveLocalizedString(value, pdfLang, alkuperainenLang);
}

export function RaporttiDocument({
  response,
  pdfLang,
  alkuperainenLang,
  t,
  themeConfig,
}: {
  response: RaporttiResponse;
  pdfLang: Kieli;
  alkuperainenLang: Kieli;
  t: Kaantaja;
  themeConfig?: CustomThemeConfig | null;
}): React.ReactElement<DocumentProps> {
  registerPdfFonts();
  const { styles } = setPdfTheme(themeConfig);
  const resolve = createResolver(pdfLang, alkuperainenLang);
  const tutkintoNimi = resolve(response.tutkinto?.nimi);
  const osaamisalaNimi = resolve(response.tutkinto?.osaamisala);
  // Merkitse osaamisalavalinnan puuttuminen, kun tutkinnolla on osaamisaloja.
  // Vanhoista tallennetuista raporteista kenttä puuttuu.
  const osaamisalaEiValittu = Boolean(response.tutkinto?.osaamisalaEiValittu);
  const tutkintonimike = resolve(response.tutkinto?.valittuTutkintonimike);
  const tutkintoLaajuus = response.tutkinto?.laajuus;
  const tutkintoLaajuusYksikko = response.tutkinto?.laajuusYksikko ?? "osp";
  const raportti = response.raportti;
  if (typeof raportti === "string" || raportti == null) {
    const content = typeof raportti === "string" ? raportti : "Raporttia ei ole saatavilla.";
    return (
      <Document pdfVersion="1.7" language={pdfLang}>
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
    <Document pdfVersion="1.7" language={pdfLang}>
      <PdfFirstPage
        t={t}
        tutkintoNimi={tutkintoNimi}
        osaamisalaNimi={osaamisalaNimi}
        osaamisalaEiValittu={osaamisalaEiValittu}
        tutkintonimike={tutkintonimike}
        data={data}
        logoSrc={reportLogoSrc}
        styles={styles}
        resolveLocalized={resolve}
      />

      <Page size="A4" style={styles.page} wrap>
        <SecondaryHeader
          tutkintoNimi={tutkintoNimi}
          t={t}
          logoSrc={reportLogoSrc}
          styles={styles}
        />
        <AiempiOsaaminenSection
          data={data.aiempiOsaaminen}
          t={t}
          styles={styles}
          resolveLocalized={resolve}
        />
      </Page>

      <Page size="A4" style={styles.page} wrap>
        <SecondaryHeader
          tutkintoNimi={tutkintoNimi}
          t={t}
          logoSrc={reportLogoSrc}
          styles={styles}
        />
        <Text style={styles.sectionTitle}>3. {t("raporttiPdf.sections.compared")}</Text>
        {osaamisalaEiValittu ? (
          <Text style={{ color: "#555555", marginBottom: 8 }}>
            {t("raporttiPdf.osaamisalaEiValittuHuomautus")}
          </Text>
        ) : null}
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
            resolveLocalized={resolve}
          />
        ) : (
          <Text>{t("raporttiPdf.structureMissing")}</Text>
        )}

        <YtoHuomautus yto={data.osaaminenSuhteessaTutkintoon.yto} t={t} />
      </Page>
    </Document>
  );
}
