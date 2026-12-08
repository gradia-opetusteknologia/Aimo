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

export type TallennusEpaonnistuiDialogProps = {
  open: boolean;
  /** Vaihtoehto 1: peruuta — jää kyselyyn. */
  onClose: () => void;
  /** Vaihtoehto 2: yritä tallentaa uudelleen. */
  onRetry: () => void;
  /** Vaihtoehto 3: poistu tallentamatta. */
  onExitWithoutSaving: () => void;
  onExited?: () => void;
};

/**
 * Kolme-nappinen dialogi, joka näytetään, jos poistumisen yhteydessä tehtävä
 * viimeinen tallennus epäonnistuu. Dialogi on rakenteellisesti valmis, mutta
 * sitä ei ole vielä kytketty tallennuksen virhetilanteisiin.
 */
export default function TallennusEpaonnistuiDialog({
  open,
  onClose,
  onRetry,
  onExitWithoutSaving,
  onExited,
}: TallennusEpaonnistuiDialogProps) {
  const { t } = useTranslation();
  return (
    <ConfirmationDialog
      open={open}
      onClose={onClose}
      onConfirm={onRetry}
      onTertiary={onExitWithoutSaving}
      onExited={onExited}
      title={t("dialogs.tallennusEpaonnistui.title")}
      bodyLines={[t("dialogs.tallennusEpaonnistui.text")]}
      cancelLabel={t("dialogs.common.cancel")}
      tertiaryLabel={t("dialogs.tallennusEpaonnistui.exitWithoutSave")}
      confirmLabel={t("dialogs.tallennusEpaonnistui.retry")}
    />
  );
}
