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

export type LopetaKyselyDialogProps = {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onExited?: () => void;
};
export default function LopetaKyselyDialog({
  open,
  onClose,
  onConfirm,
  onExited,
}: LopetaKyselyDialogProps) {
  const { t } = useTranslation();
  return (
    <ConfirmationDialog
      open={open}
      onClose={onClose}
      onConfirm={onConfirm}
      onExited={onExited}
      title={t("dialogs.exitSurvey.title")}
      bodyLines={[t("dialogs.exitSurvey.text")]}
      cancelLabel={t("dialogs.common.cancel")}
      confirmLabel={t("dialogs.exitSurvey.confirm")}
    />
  );
}
