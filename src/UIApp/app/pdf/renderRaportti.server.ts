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

import type { Kieli, RaporttiResponse } from "@ostu/models";
import { renderToBuffer } from "@react-pdf/renderer";
import { getRequestI18n } from "~/i18n/requestI18n";
import { RaporttiDocument } from "~/pdf/RaporttiPdf";
import type { Kaantaja } from "~/utils/ytoFormatter";
import { getTheme } from "../../server/theme.server";

export const KAIKKI_KIELET: readonly Kieli[] = ["fi", "sv", "en"] as const;

/**
 * Renderöi raportin PDF:t kaikilla kolmella kielellä (fi/sv/en) annetusta
 * `RaporttiResponse`-rakenteesta. LLM-tekstit pysyvät alkuperäisellä
 * kielellä; ePerusteet-pohjainen runko lokalisoidaan pyydetylle kielelle.
 *
 * Käytetään sekä haastattelun jälkeisessä live-raportissa että Omat tiedot
 * -näkymästä avattavassa tallennetussa raportissa. Teema luetaan
 * prosessitason välimuistista (ProcessingApp) ja i18n pyyntökohtaisesta
 * instanssista (ALS).
 */
export async function renderRaporttiPdfs(json: RaporttiResponse): Promise<Record<Kieli, Buffer>> {
  const themeConfig = await getTheme();
  const i18n = getRequestI18n();
  if (!i18n) {
    throw new Error("renderRaporttiPdfs: request-scoped i18n instance is not available");
  }
  const alkuperainenLang: Kieli = json.alkuperainenKieli;

  const pdfBuffers = await Promise.all(
    KAIKKI_KIELET.map(async (lang) => {
      const t: Kaantaja = i18n.getFixedT(lang);
      const element = RaporttiDocument({
        response: json,
        pdfLang: lang,
        alkuperainenLang,
        t,
        themeConfig,
      });
      const buffer = await renderToBuffer(element);
      return [lang, buffer] as const;
    }),
  );

  return pdfBuffers.reduce(
    (acc, [lang, buf]) => {
      acc[lang] = buf;
      return acc;
    },
    {} as Record<Kieli, Buffer>,
  );
}

/** Muunna PDF-puskurit base64-objektiksi selaimelle (Avaa PDF ilman verkkokutsua). */
export function pdfBuffersToBase64(buffers: Record<Kieli, Buffer>): Record<Kieli, string> {
  return {
    fi: buffers.fi.toString("base64"),
    sv: buffers.sv.toString("base64"),
    en: buffers.en.toString("base64"),
  };
}
