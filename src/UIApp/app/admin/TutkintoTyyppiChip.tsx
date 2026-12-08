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
 * Värikoodattu merkki tutkinnon tyypille (PT/AT/EAT). Käytetään sekä
 * tutkintolistassa (`admin/tutkinnot`) että lisäyswizardin katalogissa
 * (`TutkintoWizard`). Nimet luetaan käännöksistä (`admin.pages.tutkinnot.tyyppi`),
 * jotka vastaavat OPH:n koulutustyyppi-koodiston virallisia nimiä.
 */

import { Chip } from "@mui/material";
import type { Koulutustyyppi } from "@ostu/models";
import { useTranslation } from "react-i18next";

const VARI: Record<Koulutustyyppi, "info" | "secondary" | "warning"> = {
  perustutkinto: "info",
  ammattitutkinto: "secondary",
  erikoisammattitutkinto: "warning",
};

/** Renderöi tutkintotyyppimerkin; `null`-tyypillä ei renderöi mitään. */
export function TutkintoTyyppiChip({ koulutustyyppi }: { koulutustyyppi: Koulutustyyppi | null }) {
  const { t } = useTranslation();
  if (!koulutustyyppi) return null;
  return (
    <Chip
      size="small"
      variant="outlined"
      color={VARI[koulutustyyppi]}
      label={t(`admin.pages.tutkinnot.tyyppi.${koulutustyyppi}`)}
    />
  );
}
