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

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import type { ReactNode } from "react";

export type ConfirmationDialogProps = {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: ReactNode;
  bodyLines?: ReactNode[];
  cancelLabel: ReactNode;
  confirmLabel: ReactNode;
  /**
   * Valinnainen kolmas painike (esim. "Tallenna" tai "Tallenna alkuperäisten päälle").
   * Renderöityy cancel- ja confirm-painikkeiden väliin.
   */
  tertiaryLabel?: ReactNode;
  onTertiary?: () => void;
  onExited?: () => void;
};
export default function ConfirmationDialog({
  open,
  onClose,
  onConfirm,
  title,
  bodyLines,
  cancelLabel,
  confirmLabel,
  tertiaryLabel,
  onTertiary,
  onExited,
}: ConfirmationDialogProps) {
  const theme = useTheme();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: 4,
            backgroundColor: theme.palette.surfaceAlt,
            boxShadow: 0,
            p: 0,
          },
        },
        transition: {
          onExited,
        },
      }}
    >
      <DialogContent sx={{ p: { handheld: 3, desktop: 4 } }}>
        <Stack spacing={2.5}>
          <Typography variant="h3" component="h3">
            {title}
          </Typography>
          {bodyLines?.map((line, idx) => (
            <Typography
              // biome-ignore lint/suspicious/noArrayIndexKey: kiinteät tekstirivit, voivat sisältää saman rivin kahdesti
              key={idx}
              variant="body"
            >
              {line}
            </Typography>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{ px: { handheld: 3, desktop: 4 }, pb: { handheld: 3, desktop: 4 }, pt: 0 }}
      >
        <Stack
          direction="row"
          spacing={2}
          sx={{ width: "100%", flexWrap: "wrap" }}
          justifyContent="flex-end"
        >
          <Button variant="text" color="primary" onClick={onClose} autoFocus>
            {cancelLabel}
          </Button>
          {tertiaryLabel != null && (
            <Button variant="text" color="primary" onClick={onTertiary}>
              {tertiaryLabel}
            </Button>
          )}
          <Button variant="text" color="primary" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
