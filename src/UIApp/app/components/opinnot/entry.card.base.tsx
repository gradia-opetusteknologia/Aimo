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

import DeleteOutline from "@mui/icons-material/DeleteOutline";
import { Box, Button, Divider, Stack, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { type PropsWithChildren, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

export type EntryCardBaseProps = PropsWithChildren<{
  index: number;
  titleKey: string;
  labelIndexKey: string;
  removeLabelKey: string;
  onRemove?: () => void;
  titleOverride?: string;
  hideLabelIndex?: boolean;
  hasError?: boolean;
  errorPulseToken?: number;
}>;
export default function EntryCardBase({
  index,
  titleKey,
  labelIndexKey,
  removeLabelKey,
  onRemove,
  titleOverride,
  hideLabelIndex = false,
  hasError = false,
  errorPulseToken = 0,
  children,
}: EntryCardBaseProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorMain = (theme as any).palette.error.main;
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hasError && errorPulseToken > 0 && boxRef.current) {
      boxRef.current.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-3px)" },
          { transform: "translateX(3px)" },
          { transform: "translateX(-2px)" },
          { transform: "translateX(2px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 300, easing: "ease-in-out" },
      );
    }
  }, [hasError, errorPulseToken]);
  return (
    <Box
      ref={boxRef}
      sx={{
        border: "1px solid",
        borderColor: hasError ? errorMain : (theme as any).palette.outlineVariant,
        borderRadius: "12px",
        p: 2,
        backgroundColor: (theme as any).palette.surfaceAlt,
        boxShadow: hasError ? `0 0 0 1px ${errorMain}` : "none",
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
        <Stack direction="column" spacing={0}>
          <Typography variant="h3" component="h2" sx={{ mb: hideLabelIndex ? 0 : 0.5 }}>
            {titleOverride ?? t(titleKey as any)}
          </Typography>
          {!hideLabelIndex && (
            <Typography component="span" variant="body2" color="text.secondary">
              {t(labelIndexKey as any, { index: index + 1 } as any)}
            </Typography>
          )}
        </Stack>
        <Button
          onClick={onRemove}
          color="error"
          startIcon={<DeleteOutline />}
          aria-label={t(removeLabelKey as any) as string}
          sx={{
            fontSize: "0.875rem",
            lineHeight: "1.25rem",
            fontWeight: 500,
            letterSpacing: "0.1px",
            textTransform: "none",
            px: 2,
            py: 1.25,
            minWidth: 0,
            minHeight: 0,
            "& .MuiSvgIcon-root": {
              fontSize: "1.5rem",
            },
            "& .MuiButton-startIcon": {
              marginLeft: 0,
              marginRight: 1,
            },
            "@media (min-width: 1200px)": {
              fontSize: "0.875rem",
              lineHeight: "1.25rem",
              "& .MuiSvgIcon-root": {
                fontSize: "1.5rem",
              },
            },
          }}
        >
          {t(removeLabelKey as any)}
        </Button>
      </Stack>

      <Divider sx={{ mt: 1, mb: 2, borderColor: (theme as any).palette.outlineVariant }} />

      {children}
    </Box>
  );
}
