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

export function HorizontalLegend({ t }: { t: Kaantaja; styles: PdfStyles }) {
  return (
    <View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: 8,
          width: "100%",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ marginTop: -4.5 }}>
            <DoubleDot label={t("raporttiPdf.legend.osaamista")} />
          </View>
          <Text style={{ marginLeft: -2, marginRight: 4 }}>=</Text>
          <Text>{t("raporttiPdf.legend.osaamista")}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ marginTop: -4.5 }}>
            <Dot label={t("raporttiPdf.legend.jonkinVerran")} />
          </View>
          <Text style={{ marginLeft: -2, marginRight: 4 }}>=</Text>
          <Text>{t("raporttiPdf.legend.jonkinVerran")}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ marginTop: -4.5 }}>
            <OutlineDot label={t("raporttiPdf.legend.eiTunnistettu")} />
          </View>
          <Text style={{ marginLeft: -2, marginRight: 4 }}>=</Text>
          <Text>{t("raporttiPdf.legend.eiTunnistettu")}</Text>
        </View>
      </View>
    </View>
  );
}
