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

import type {
  OsaamisTaso,
  RaporttiOsaaminenKohta,
  RaporttiOsaaminenKohtaGroupType,
  RaporttiOsaaminenKohtaUnitType,
} from "@ostu/models";
import { Text, View } from "@react-pdf/renderer";
import React from "react";
import { Dot, DoubleDot, OutlineDot } from "./Dot";
import type { PdfStyles } from "./PdfStyles";

function osaamisTasoDot(taso: OsaamisTaso) {
  switch (taso) {
    case "osaamista":
      return DoubleDot;
    case "jonkin_verran_osaamista":
      return Dot;
    case "ei_tunnistettu":
    default:
      return OutlineDot;
  }
}
export function OsaaminenKohtaView({
  node,
  styles,
  t,
}: {
  node: RaporttiOsaaminenKohta;
  styles: PdfStyles;
  t: (key: string, opt?: any) => string;
}) {
  if ((node as RaporttiOsaaminenKohtaGroupType).type === "group") {
    const group = node as RaporttiOsaaminenKohtaGroupType;
    return (
      <View style={{ marginTop: 0, marginBottom: 12 }}>
        {group.nimi ? (
          <Text style={styles.smallTitle}>
            {group.nimi}
            {group.laajuusMin || group.laajuusMax
              ? ` | ${group.laajuusMin ?? ""}${group.laajuusMax ? `-${group.laajuusMax}` : ""} osp`
              : ""}
          </Text>
        ) : null}
        {group.kuvaus ? (
          <Text style={{ color: "#444444", marginTop: 2 }}>{group.kuvaus}</Text>
        ) : null}
        <View style={{ marginLeft: 8, marginTop: 2 }}>
          {group.osat?.map((child, idx) => (
            <OsaaminenKohtaView key={idx} node={child} styles={styles} t={t} />
          ))}
        </View>
      </View>
    );
  }
  const unit = node as RaporttiOsaaminenKohtaUnitType;
  const DotComp = osaamisTasoDot(unit.taso);
  const label = () => {
    switch (unit.taso) {
      case "osaamista":
        return t("raporttiPdf.legend.osaamista");
      case "jonkin_verran_osaamista":
        return t("raporttiPdf.legend.jonkinVerran");
      case "ei_tunnistettu":
      default:
        return t("raporttiPdf.legend.eiTunnistettu");
    }
  };
  return (
    <View
      wrap={false}
      minPresenceAhead={60}
      style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 8 }}
    >
      <View>
        <DotComp label={label()} />

        <Text
          style={{
            position: "absolute",
            fontSize: 1,
            color: "#ffffff",
            left: 0,
            top: 0,
            opacity: 0,
          }}
        >
          {label()}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text>
          {unit.nimi}
          {unit.laajuus ? `, ${unit.laajuus} osp` : ""}
        </Text>
        {unit.analyysi ? (
          <Text style={{ color: "#555555", marginTop: 6 }}>{unit.analyysi}</Text>
        ) : null}
      </View>
    </View>
  );
}
