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

import { Text, View } from "@react-pdf/renderer";
import type { Kaantaja } from "~/utils/ytoFormatter";
import { Dot, DoubleDot, OutlineDot } from "./Dot";
import type { PdfStyles } from "./PdfStyles";

export function Legend({
  tasot,
  lukumaarat,
  t,
  styles,
}: {
  tasot?: {
    osaamista?: string[];
    jonkin_verran_osaamista?: string[];
    ei_tunnistettu?: string[];
  };
  lukumaarat?: {
    osaamista: number;
    jonkin_verran_osaamista: number;
    ei_tunnistettu: number;
  };
  t: Kaantaja;
  styles: PdfStyles;
}) {
  const count = (arr?: string[]) => (Array.isArray(arr) ? arr.length : 0);
  const osaamistalbl = lukumaarat?.osaamista ?? count(tasot?.osaamista);
  const jonkinLbl = lukumaarat?.jonkin_verran_osaamista ?? count(tasot?.jonkin_verran_osaamista);
  const eiLbl = lukumaarat?.ei_tunnistettu ?? count(tasot?.ei_tunnistettu);
  const unit = t("raporttiPdf.legend.unit");
  return (
    <View>
      <View style={styles.dotLegendRow}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ marginTop: -4.5 }}>
            <DoubleDot label={t("raporttiPdf.legend.osaamista")} />
          </View>
          <Text>{t("raporttiPdf.legend_full.osaamista")}</Text>
        </View>
        <Text>
          {osaamistalbl} {unit}
        </Text>
      </View>
      <View style={styles.dotLegendRow}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ marginTop: -4.5 }}>
            <Dot label={t("raporttiPdf.legend.jonkinVerran")} />
          </View>
          <Text>{t("raporttiPdf.legend_full.jonkinVerran")}</Text>
        </View>
        <Text>
          {jonkinLbl} {unit}
        </Text>
      </View>
      <View style={styles.dotLegendRowLast}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ marginTop: -4.5 }}>
            <OutlineDot label={t("raporttiPdf.legend.eiTunnistettu")} />
          </View>
          <Text>{t("raporttiPdf.legend_full.eiTunnistettu")}</Text>
        </View>
        <Text>
          {eiLbl} {unit}
        </Text>
      </View>
    </View>
  );
}
