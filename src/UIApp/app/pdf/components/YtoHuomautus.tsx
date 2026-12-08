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

/**
 * Yhteisten tutkinnon osien lähdeopinnot ja tähtimerkinnän selite raportin
 * kolmannen osion loppuun. Vastaa web-näkymän `YtoHuomautus`-lohkoa.
 */

import type { RaporttiYtoTiedot } from "@ostu/models";
import { Text, View } from "@react-pdf/renderer";
import { type Kaantaja, muotoileYtoHuomautus } from "~/utils/ytoFormatter";

export function YtoHuomautus({ yto, t }: { yto: RaporttiYtoTiedot | undefined; t: Kaantaja }) {
  const { lahdeRivi, tahtiRivi } = muotoileYtoHuomautus(yto, t);
  if (!lahdeRivi && !tahtiRivi) return null;
  return (
    <View style={{ marginTop: 16 }} wrap={false}>
      {lahdeRivi ? <Text style={{ color: "#555555" }}>{lahdeRivi}</Text> : null}
      {tahtiRivi ? <Text style={{ color: "#555555", marginTop: 4 }}>{tahtiRivi}</Text> : null}
    </View>
  );
}
