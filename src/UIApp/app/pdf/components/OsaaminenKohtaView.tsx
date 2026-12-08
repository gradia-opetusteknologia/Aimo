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

// biome-ignore-all lint/suspicious/noArrayIndexKey: PDF renderöidään kerran staattisesta datasta, listoja ei järjestetä uudelleen

import type {
  LocalizedString,
  OsaamisTaso,
  RaporttiOsaAlue,
  RaporttiOsaaminenKohta,
  RaporttiOsaaminenKohtaGroupType,
  RaporttiOsaaminenKohtaUnitType,
} from "@ostu/models";
import { Text, View } from "@react-pdf/renderer";
import { muotoileUnitAnalyysiRivit } from "~/utils/aiempiOsaaminenFormatter";
import type { Kaantaja } from "~/utils/ytoFormatter";
import { Dot, DoubleDot, OutlineDot } from "./Dot";
import { DOT_WIDTH_PDF, type PdfStyles } from "./PdfStyles";

function osaamisTasoDot(taso: OsaamisTaso) {
  switch (taso) {
    case "osaamista":
      return DoubleDot;
    case "jonkin_verran_osaamista":
      return Dot;
    default:
      return OutlineDot;
  }
}

function osaamisTasoLabel(taso: OsaamisTaso, t: Kaantaja): string {
  switch (taso) {
    case "osaamista":
      return t("raporttiPdf.legend.osaamista");
    case "jonkin_verran_osaamista":
      return t("raporttiPdf.legend.jonkinVerran");
    default:
      return t("raporttiPdf.legend.eiTunnistettu");
  }
}

/**
 * Pallon rinnalla kulkeva saavutettavuusteksti. `@react-pdf` ei tue
 * `aria-hidden`-piilotusta, joten selite piirretään läpinäkyvänä 1 pt:n
 * tekstinä pallon päälle samoin kuin tutkinnon osien riveillä.
 */
function PalloSelite({ label }: { label: string }) {
  return (
    <Text
      style={{ position: "absolute", fontSize: 1, color: "#ffffff", left: 0, top: 0, opacity: 0 }}
    >
      {label}
    </Text>
  );
}

/**
 * Pallosarakkeen leveys: pallot, niiden oma 6 pt:n oikea marginaali ja tila
 * tähdelle. Tila varataan myös tähdettömiltä riveiltä, jotta nimet pysyvät
 * samassa linjassa riippumatta siitä, onko rivillä tähteä.
 */
const PALLO_SARAKE_PDF = DOT_WIDTH_PDF + 14;

/**
 * Pallojen perään tuleva OPH-liitteiden "osaamisen vastaavuus puuttuu" -tähti.
 * Selite on sivun lopun YTO-huomautuksessa.
 */
function TaydennysTahti() {
  return <Text>*</Text>;
}

/**
 * Yhteisen tutkinnon osan osa-alue omalla pallollaan ja sääntöperustelullaan.
 */
function OsaAlueRivi({
  osaAlue,
  t,
  resolveLocalized,
}: {
  osaAlue: RaporttiOsaAlue;
  t: Kaantaja;
  resolveLocalized: LocalizedResolver;
}) {
  const DotComp = osaamisTasoDot(osaAlue.taso);
  const label = osaamisTasoLabel(osaAlue.taso, t);
  const peruste = resolveLocalized(osaAlue.peruste);
  return (
    <View
      wrap={false}
      minPresenceAhead={40}
      style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 4 }}
    >
      <View style={{ flexDirection: "row", width: PALLO_SARAKE_PDF }}>
        <DotComp label={label} />
        <PalloSelite label={label} />
        {osaAlue.taydennysMerkinta ? <TaydennysTahti /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text>
          {resolveLocalized(osaAlue.nimi)}
          {osaAlue.laajuus ? `, ${osaAlue.laajuus} osp` : ""}
        </Text>
        {peruste ? <Text style={{ color: "#555555", marginTop: 2 }}>{peruste}</Text> : null}
      </View>
    </View>
  );
}

/**
 * `resolveLocalized` saa rakennepuun LocalizedString-arvot resolvoitua yhteen
 * stringiin samalla fallback-järjestyksellä koko dokumentin ajan (pyydetty
 * PDF-kieli → raportin alkuperäinen kieli → suomi). Funktio annetaan
 * `RaporttiPdf`-juurikomponentista propsina.
 */
export type LocalizedResolver = (value: LocalizedString | null | undefined) => string;

export function OsaaminenKohtaView({
  node,
  styles,
  t,
  resolveLocalized,
  edellinenOnRyhma = false,
}: {
  node: RaporttiOsaaminenKohta;
  styles: PdfStyles;
  t: Kaantaja;
  resolveLocalized: LocalizedResolver;
  edellinenOnRyhma?: boolean;
}) {
  if ((node as RaporttiOsaaminenKohtaGroupType).type === "group") {
    const group = node as RaporttiOsaaminenKohtaGroupType;
    const groupNimi = resolveLocalized(group.nimi);
    // Ryhmien väli vain sisarusten väliin, ei ryhmän alle: @react-pdf laskee
    // alamarginaalin mahtumiseen (juuri mahtuva puu siirtyisi kokonaan
    // seuraavalle sivulle), ja sisäkkäisten ryhmien alavälit kasautuvat puun
    // loppuun, josta katkaistut tyhjät jäännökset tekisivät tyhjän sivun.
    return (
      <View style={{ marginTop: edellinenOnRyhma ? 12 : 0 }}>
        {groupNimi ? (
          <Text style={styles.smallTitle}>
            {groupNimi}
            {group.laajuusMin || group.laajuusMax
              ? ` | ${group.laajuusMin ?? ""}${group.laajuusMax ? `-${group.laajuusMax}` : ""} osp`
              : ""}
          </Text>
        ) : null}
        {group.kuvaus ? (
          <Text style={{ color: "#444444", marginTop: 2 }}>{group.kuvaus}</Text>
        ) : null}
        {group.ytoTunnistamatta ? (
          <Text style={{ ...styles.smallMuted, marginBottom: 2 }}>
            {t("raporttiPdf.yto.tunnistamattaHuomautus")}
          </Text>
        ) : null}
        <View style={{ marginLeft: 8, marginTop: 2 }}>
          {group.osat?.map((child, idx) => (
            <OsaaminenKohtaView
              key={idx}
              node={child}
              styles={styles}
              t={t}
              resolveLocalized={resolveLocalized}
              edellinenOnRyhma={group.osat?.[idx - 1]?.type === "group"}
            />
          ))}
        </View>
      </View>
    );
  }
  const unit = node as RaporttiOsaaminenKohtaUnitType;
  const unitNimi = resolveLocalized(unit.nimi);
  const DotComp = osaamisTasoDot(unit.taso);
  const label = osaamisTasoLabel(unit.taso, t);
  // Osa-alueet jäävät otsikkorivin `wrap={false}`-lohkon ulkopuolelle, jotta
  // kolmentoista rivin lista saa katketa sivunvaihdossa.
  return (
    <View style={{ marginTop: 8 }}>
      <View
        wrap={false}
        minPresenceAhead={60}
        style={{ flexDirection: "row", alignItems: "flex-start" }}
      >
        <View style={{ flexDirection: "row", width: PALLO_SARAKE_PDF }}>
          <DotComp label={label} />
          <PalloSelite label={label} />
          {unit.taydennysMerkinta ? <TaydennysTahti /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text>
            {unitNimi}
            {unit.laajuus ? `, ${unit.laajuus} osp` : ""}
          </Text>
          {muotoileUnitAnalyysiRivit(unit.analyysi, t, resolveLocalized).map((rivi) => (
            <Text key={rivi} style={{ color: "#555555", marginTop: 6 }}>
              {rivi}
            </Text>
          ))}
        </View>
      </View>
      {unit.osaAlueet?.length ? (
        <View style={{ marginLeft: DOT_WIDTH_PDF, marginTop: 2 }}>
          {unit.osaAlueet.map((osaAlue) => (
            <OsaAlueRivi
              key={osaAlue.id}
              osaAlue={osaAlue}
              t={t}
              resolveLocalized={resolveLocalized}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
