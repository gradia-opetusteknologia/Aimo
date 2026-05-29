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

import { Box, Typography } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { useTheme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import type { IndicatorStage } from "./progress.indicator";

export type HandheldProgressStripProps = {
  stage: IndicatorStage;
  translateStepLabels?: boolean;
  sx?: SxProps<Theme>;
};
export default function HandheldProgressStrip({
  stage,
  translateStepLabels = true,
  sx,
}: HandheldProgressStripProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const stageLabel = t(`stage.${stage.stageTitle}` as any);
  const currentStepLabel = stage.steps[stage.stepIndex]
    ? translateStepLabels
      ? t(`stageStep.${stage.steps[stage.stepIndex]}` as any)
      : stage.steps[stage.stepIndex]
    : "";
  const totalSteps = stage.steps.length;
  const currentStep = Math.min(stage.stepIndex + 1, totalSteps);
  return (
    <Box
      component="nav"
      aria-label={t("nav.progress_indicator") as string}
      sx={{
        bgcolor: theme.palette.background.paper,
        borderBottom: `1px solid ${theme.palette.divider}`,
        py: 0.75,
        px: 2,
        display: { handheld: "block", desktop: "none" },
        ...sx,
      }}
    >
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          fontSize: "0.8rem",
          fontWeight: 500,
          textAlign: "center",
        }}
      >
        {`${stage.stageIndex}/${stage.stageCount}: ${stageLabel} > ${currentStep}/${totalSteps}: ${currentStepLabel}`}
      </Typography>
    </Box>
  );
}
