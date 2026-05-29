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

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export type NavigationButtonsProps = {
  showPrevious?: boolean;
  showNext?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
  previousLabel?: string;
  nextLabel?: string;
  extraLeft?: ReactNode;
  extraRight?: ReactNode;
  disablePrevious?: boolean;
  disableNext?: boolean;
  sx?: SxProps<Theme>;
  fullBleed?: boolean;
  fixed?: boolean;
};
export function NavigationButtons({
  showPrevious = true,
  showNext = true,
  onPrevious,
  onNext,
  previousLabel,
  nextLabel,
  extraLeft,
  extraRight,
  disablePrevious,
  disableNext,
  sx,
  fullBleed = false,
  fixed = true,
}: NavigationButtonsProps) {
  const { t } = useTranslation();
  const prevText = previousLabel ?? t("nav.previous");
  const nextText = nextLabel ?? t("nav.next");
  const isVisible = !!showPrevious || !!showNext || !!extraLeft;
  if (!isVisible) return null;
  return (
    <Box component="nav" aria-label={t("nav.step_navigation")}>
      <Box
        id="app-bottombar"
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          mt: 3,
          py: { handheld: 1.5, desktop: 3 },
          px: { handheld: 1.5, desktop: 3 },
          bgcolor: "transparent",
          color: (theme) => theme.palette.text.primary,
          position: fixed ? "fixed" : "sticky",
          bottom: 0,
          left: fixed ? 0 : undefined,
          right: fixed ? 0 : undefined,
          zIndex: (theme) => theme.zIndex.appBar - 1,
          ...(fullBleed && { width: "100vw", ml: "calc(50% - 50vw)", mr: "calc(50% - 50vw)" }),
          ...sx,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: { handheld: 1, desktop: 2 } }}>
          {showPrevious && (
            <Button
              size="large"
              variant="text"
              color="inherit"
              data-nav="previous"
              startIcon={<ArrowBackIcon />}
              onClick={onPrevious}
              disabled={disablePrevious}
              aria-label={prevText}
            >
              {prevText}
            </Button>
          )}
          {extraLeft}
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: { handheld: 1, desktop: 2 } }}>
          {extraRight}
          {showNext && (
            <Button
              size="large"
              variant="contained"
              startIcon={<ArrowForwardIcon />}
              onClick={onNext}
              disabled={disableNext}
              sx={{ minWidth: 0 }}
              aria-label={nextText}
            >
              {nextText}
            </Button>
          )}
        </Box>
      </Box>
    </Box>
  );
}
export default NavigationButtons;
