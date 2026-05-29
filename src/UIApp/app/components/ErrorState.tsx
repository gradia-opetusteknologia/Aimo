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

import ReplayIcon from "@mui/icons-material/Replay";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Button, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export type ErrorStateProps = {
  message?: string | ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  iconSize?: number;
};
export default function ErrorState({
  message,
  onRetry,
  retryLabel,
  iconSize = 40,
}: ErrorStateProps) {
  const { t } = useTranslation();
  return (
    <Stack spacing={2} alignItems="center" sx={{ py: 6, textAlign: "center" }}>
      <WarningAmberIcon color="error" sx={{ fontSize: iconSize }} />
      <Typography variant="h6" component="div">
        {typeof message === "string" ? message : (message ?? t("common.error.generic"))}
      </Typography>
      {onRetry && (
        <Button variant="contained" startIcon={<ReplayIcon />} onClick={onRetry}>
          {retryLabel ?? t("common.retry")}
        </Button>
      )}
    </Stack>
  );
}
