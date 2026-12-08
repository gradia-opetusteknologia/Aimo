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

import { Alert } from "@mui/material";
import { useTranslation } from "react-i18next";

export type EsitaytonIlmoitusProps = {
  /**
   * Aiempien esitietojen tallennushetki ISO-muodossa (`paivitettyAt`).
   * Muotoillaan vasta tässä aktiivisella UI-kielellä, jotta päivämäärä seuraa
   * kielen vaihtoa ilman loaderin revalidointia.
   */
  paivitetty?: string | null;
  onClose: () => void;
};

/**
 * Kertoo opiskelijalle, että esitiedot on esitäytetty hänen aiemmasta
 * kyselystään. Ilman tätä esitäyttö tapahtuu täysin hiljaisesti, eikä
 * opiskelija huomaa tarkistaa mahdollisesti kuukausia vanhoja tietoja.
 *
 * Suljettavissa: palkki toistuisi muuten jokaisella esitietosivulla senkin
 * jälkeen, kun viesti on luettu.
 */
export default function EsitaytonIlmoitus({ paivitetty, onClose }: EsitaytonIlmoitusProps) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language || "fi").slice(0, 2);
  const paiva = muotoilePvm(paivitetty, locale);

  return (
    <Alert
      severity="info"
      // `Alert`in oletusrooli on `alert`, joka keskeyttää ruudunlukijan heti.
      // Tämä on staattinen taustatieto, joten kohteliaampi `status` riittää.
      role="status"
      onClose={onClose}
      closeText={t("esitaytto.sulje")}
      sx={{ mb: 2 }}
    >
      {paiva ? t("esitaytto.ilmoitusPaivalla", { paiva }) : t("esitaytto.ilmoitus")}
    </Alert>
  );
}

function muotoilePvm(iso: string | null | undefined, locale: string): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso));
  } catch {
    return iso;
  }
}
