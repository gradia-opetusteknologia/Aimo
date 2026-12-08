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

import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import type { Kieli } from "@ostu/models";
import dayjs, { type Dayjs } from "dayjs";
import "dayjs/locale/fi";
import "dayjs/locale/sv";
import "dayjs/locale/en-gb";

/** Sovelluksen kieli -> dayjs-lokaali. `en` näytetään eurooppalaisittain (en-gb). */
const DAYJS_LOCALE: Record<Kieli, string> = { fi: "fi", sv: "sv", en: "en-gb" };

const ISO = "YYYY-MM-DD";

function isoToDayjs(value: string | undefined): Dayjs | null {
  if (!value) return null;
  const d = dayjs(value);
  return d.isValid() ? d : null;
}

/**
 * MUI X DatePicker, joka noudattaa sovelluksen i18n-kieltä (kalenteri, kuukausien
 * nimet ja näytettävä päivämääräformaatti). Arvot kuljetetaan ISO-merkkijonoina
 * (`YYYY-MM-DD`), jotta käyttö pysyy yhteensopivana taustahakujen kanssa.
 */
export function LocalizedDatePicker({
  label,
  value,
  onChange,
  lang,
  minDate,
  maxDate,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  lang: Kieli;
  minDate?: string;
  maxDate?: string;
}) {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale={DAYJS_LOCALE[lang] ?? "fi"}>
      <DatePicker
        label={label}
        value={isoToDayjs(value)}
        onChange={(d) => onChange(d?.isValid() ? d.format(ISO) : "")}
        minDate={isoToDayjs(minDate) ?? undefined}
        maxDate={isoToDayjs(maxDate) ?? undefined}
        slotProps={{ textField: { size: "small" }, field: { clearable: true } }}
      />
    </LocalizationProvider>
  );
}
