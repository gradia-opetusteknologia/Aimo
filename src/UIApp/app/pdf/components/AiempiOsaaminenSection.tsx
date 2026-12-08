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

import type { LocalizedString, RaporttiData } from "@ostu/models";
import { Text, View } from "@react-pdf/renderer";
import {
  haeMuotoillutHarrastukset,
  haeMuotoillutKortit,
  haeMuotoillutOpinnot,
  haeMuotoillutUlkomaanOpinnot,
  haeMuotoiltuPeruskoulu,
  haeMuotoiltuTyokokemus,
  haeMuotoiltuUlkomaanPeruskoulu,
  type MuotoiltuOsaaminenKohta,
} from "~/utils/aiempiOsaaminenFormatter";
import type { Kaantaja } from "~/utils/ytoFormatter";
import type { PdfStyles } from "./PdfStyles";

export function AiempiOsaaminenSection({
  data,
  t,
  styles,
  resolveLocalized,
}: {
  data: RaporttiData["aiempiOsaaminen"];
  t: Kaantaja;
  styles: PdfStyles;
  resolveLocalized: (value: LocalizedString | null | undefined) => string;
}) {
  const {
    opinnot,
    opinnotUlkomailla,
    luvatJaKortit,
    tyokokemus,
    vapaaAikaJaHarrastukset,
    kenttametatiedot,
  } = data;
  const muotoiltuPeruskoulu = haeMuotoiltuPeruskoulu(opinnot?.perusKoulu, t, kenttametatiedot);
  const ulkomaanPeruskoulu = haeMuotoiltuUlkomaanPeruskoulu(opinnot?.perusKoulu, t);
  const muotoillutOpinnot = haeMuotoillutOpinnot(opinnot?.koulutukset ?? [], t, kenttametatiedot);
  const ulkomaanOpinnot = haeMuotoillutUlkomaanOpinnot(opinnotUlkomailla, t);
  const muotoiltuTyokokemus = haeMuotoiltuTyokokemus(tyokokemus ?? [], t);
  const muotoillutKortit = haeMuotoillutKortit(luvatJaKortit?.items ?? [], t);
  const muotoillutHarrastukset = haeMuotoillutHarrastukset(
    vapaaAikaJaHarrastukset ?? [],
    t,
    resolveLocalized,
  );
  const FormattedItem = ({ item, idx }: { item: MuotoiltuOsaaminenKohta; idx: number }) => (
    <View style={{ marginBottom: 2, flexDirection: "row" }}>
      <Text style={{ width: 12, textAlign: "right", marginRight: 4 }}>{idx + 1}.</Text>
      <View style={{ flex: 1 }}>
        <Text>{item.title}</Text>
        {item.lines.map((line, lIdx) => (
          <Text key={lIdx} style={[styles.smallMuted, { marginTop: 1 }]}>
            {line}
          </Text>
        ))}
        {item.lahde === "opintopolku" && (
          <Text style={[styles.smallMuted, { marginTop: 1 }]}>{t("opintopolku.reportSource")}</Text>
        )}
      </View>
    </View>
  );
  return (
    <View>
      <Text style={styles.sectionTitle}>2. {t("raporttiPdf.sections.aiempi")}</Text>
      <View style={styles.bubble}>
        <View>
          <Text style={styles.smallTitle}>{t("yhteenveto.opinnot")}</Text>
          {muotoiltuPeruskoulu || muotoillutOpinnot.length > 0 ? (
            <>
              {muotoiltuPeruskoulu && <FormattedItem item={muotoiltuPeruskoulu} idx={0} />}
              {muotoillutOpinnot.map((item, idx) => (
                <FormattedItem key={idx} item={item} idx={muotoiltuPeruskoulu ? idx + 1 : idx} />
              ))}
            </>
          ) : (
            <Text>{t("yhteenveto.empty.opinnot")}</Text>
          )}
        </View>

        {(ulkomaanPeruskoulu || ulkomaanOpinnot.length > 0) && (
          <View style={{ marginTop: 8 }}>
            <Text style={styles.smallTitle}>{t("opinnot.ulkomailla.sectionTitle")}</Text>
            {ulkomaanPeruskoulu && <FormattedItem item={ulkomaanPeruskoulu} idx={0} />}
            {ulkomaanOpinnot.map((item, idx) => (
              <FormattedItem key={idx} item={item} idx={ulkomaanPeruskoulu ? idx + 1 : idx} />
            ))}
          </View>
        )}

        <View style={{ marginTop: 8 }}>
          <Text style={styles.smallTitle}>{t("kortit.heading")}</Text>
          {muotoillutKortit.length > 0 ? (
            muotoillutKortit.map((item, idx) => <FormattedItem key={idx} item={item} idx={idx} />)
          ) : (
            <Text>{t("yhteenveto.empty.kortit")}</Text>
          )}
        </View>

        <View style={{ marginTop: 8 }}>
          <Text style={styles.smallTitle}>{t("yhteenveto.tyokokemus")}</Text>
          {muotoiltuTyokokemus.length > 0 ? (
            muotoiltuTyokokemus.map((item, idx) => (
              <FormattedItem key={idx} item={item} idx={idx} />
            ))
          ) : (
            <Text>{t("yhteenveto.empty.tyokokemus")}</Text>
          )}
        </View>

        <View style={{ marginTop: 8 }}>
          <Text style={styles.smallTitle}>{t("raporttiPdf.hobbies.title")}</Text>
          {muotoillutHarrastukset.length > 0 ? (
            muotoillutHarrastukset.map((item, idx) => (
              <FormattedItem key={idx} item={item} idx={idx} />
            ))
          ) : (
            <Text>{t("raporttiPdf.hobbies.empty")}</Text>
          )}
        </View>
      </View>
    </View>
  );
}
