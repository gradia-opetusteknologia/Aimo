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

import { useTranslation } from "react-i18next";
import ConfirmationDialog from "~/components/dialogs/confirmation.dialog";

export type TallennaKyselyDialogProps = {
  open: boolean;
  /** Peruutus — palauttaa kyselynäkymään. */
  onClose: () => void;
  /** "Poistu": huuhtelee odottavat muutokset ja poistuu. */
  onExit: () => void;
  onExited?: () => void;
};

/**
 * Poistumisen vahvistusdialogi, joka avataan, kun käyttäjä painaa yläpalkin
 * Poistu-painiketta kesken kyselyn.
 *
 * Dialogissa on kaksi vaihtoehtoa, ei kolmea: esitietolomake tallentuu
 * automaattisesti, joten "poistu tallentamatta" ei ole enää mielekäs valinta —
 * tiedot ovat jo palvelimella, eikä sitä voi valinnalla perua. Dialogi jää
 * silti paikalleen, koska poistuminen keskeyttää kyselyn ja on siksi syytä
 * vahvistaa.
 */
export default function TallennaKyselyDialog({
  open,
  onClose,
  onExit,
  onExited,
}: TallennaKyselyDialogProps) {
  const { t } = useTranslation();
  return (
    <ConfirmationDialog
      open={open}
      onClose={onClose}
      onConfirm={onExit}
      onExited={onExited}
      title={t("dialogs.tallennaKysely.title")}
      bodyLines={[t("dialogs.tallennaKysely.text")]}
      cancelLabel={t("dialogs.common.cancel")}
      confirmLabel={t("dialogs.tallennaKysely.exit")}
    />
  );
}
