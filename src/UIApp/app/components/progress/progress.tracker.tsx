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
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTranslation } from "react-i18next";

export type StageProgress = {
  stageIndex: number;
  stageCount: number;
  stageTitle: string;
  steps: string[];
  stepIndex: number;
  stepFraction?: number;
};
export type ProgressTrackerProps = {
  stage: StageProgress;
  orientation?: "auto" | "horizontal" | "vertical";
  sx?: SxProps<Theme>;
};
export default function ProgressTracker({ stage, orientation = "auto", sx }: ProgressTrackerProps) {
  const theme = useTheme();
  const isSmall = useMediaQuery(theme.breakpoints.down("desktop"));
  const dir = orientation === "auto" ? (isSmall ? "horizontal" : "vertical") : orientation;
  const { t } = useTranslation();
  const translateKey = (key: string): string => t(key);
  const steps = stage.steps.map((label, idx) => ({ id: String(idx), label }));
  const activeIndex = stage.stepIndex ?? 0;
  const progressWithinStep = stage.stepFraction ?? 0;
  const segments = Math.max(1, steps.length - 1);
  const segmentSize = 1 / segments;
  const clampedWithin = Math.max(0, Math.min(1, progressWithinStep));
  const activePercent = Math.max(
    0,
    Math.min(1, activeIndex * segmentSize + clampedWithin * segmentSize),
  );
  const toolbarMinHeight = theme.mixins.toolbar?.minHeight;
  const toolbarHeight = typeof toolbarMinHeight === "number" ? toolbarMinHeight : 64;
  const axisHeight = 120;
  const wrapperCommon: SxProps<Theme> =
    dir === "vertical"
      ? {
          position: "fixed",
          top: toolbarHeight + 16,
          left: theme.spacing(2),
          zIndex: theme.zIndex.appBar - 1,
          pointerEvents: "none",
        }
      : {
          position: "relative",
          top: "auto",
          zIndex: theme.zIndex.appBar - 1,
          px: 2,
          pt: 1,
          bgcolor: (t) => t.palette.background.default,
        };
  const dotSize = 16;
  const dotRadius = dotSize / 2;
  return (
    <Box sx={{ ...wrapperCommon, ...sx }}>
      <Box sx={{ pl: dir === "vertical" ? `${dotRadius}px` : 0 }}>
        {(stage.stageTitle || (stage.stageIndex && stage.stageCount)) && (
          <Typography variant="h4" component="h4" sx={{ fontWeight: 700, mb: 2 }}>
            {stage.stageIndex && stage.stageCount
              ? `${stage.stageIndex}/${stage.stageCount}: `
              : ""}
            {translateKey(`stage.${stage.stageTitle}`)}
          </Typography>
        )}

        <Box
          sx={{
            position: "relative",
            display: "flex",
            flexDirection: dir === "vertical" ? "row" : "column",
            alignItems: dir === "vertical" ? "flex-start" : "stretch",
            height: dir === "vertical" ? axisHeight + 30 : "auto",
          }}
        >
          <Box
            sx={{
              position: "relative",
              ...(dir === "vertical"
                ? { width: 4, height: axisHeight }
                : { height: 4, width: "100%", minWidth: 260 }),
              bgcolor: "action.hover",
              borderRadius: 2,
              mr: dir === "vertical" ? 2 : 0,
            }}
          >
            <Box
              sx={{
                position: "absolute",
                top: 0,
                left: 0,
                bgcolor: "primary.main",
                borderRadius: 2,
                transition: "all 250ms ease",
                ...(dir === "vertical"
                  ? { width: "100%", height: `${activePercent * 100}%` }
                  : { height: "100%", width: `${activePercent * 100}%` }),
              }}
            />

            {steps.map((step, index) => {
              const isActive = index === activeIndex;
              const isCompleted = index < activeIndex;
              const position = `${(index / segments) * 100}%`;
              return (
                <Box
                  key={`dot-${step.id}`}
                  sx={{
                    position: "absolute",
                    transform: "translate(-50%, -50%)",
                    ...(dir === "vertical"
                      ? { top: position, left: "50%" }
                      : { left: position, top: "50%" }),
                    width: 16,
                    height: 16,
                    borderRadius: "50%",
                    bgcolor: isCompleted || isActive ? "primary.main" : "action.disabled",
                  }}
                />
              );
            })}
          </Box>

          {dir === "horizontal" ? (
            <Box sx={{ position: "relative", height: 24, mt: 1, width: "100%" }}>
              {steps.map((step, index) => {
                const isActive = index === activeIndex;
                const position = `${(index / segments) * 100}%`;
                const widthCss = `calc(100% / ${steps.length})`;
                const first = index === 0;
                const last = index === steps.length - 1;
                return (
                  <Typography
                    key={`hlabel-${step.id}`}
                    variant="body"
                    sx={{
                      position: "absolute",
                      left: first ? 0 : last ? "100%" : position,
                      transform: first ? "none" : last ? "translateX(-100%)" : "translateX(-50%)",
                      width: widthCss,
                      maxWidth: widthCss,
                      textAlign: first ? "left" : last ? "right" : "center",
                      fontWeight: isActive ? 700 : 500,
                      textDecoration: isActive ? "underline" : "none",
                      whiteSpace: "normal",
                      wordBreak: "break-word",
                    }}
                  >
                    {translateKey(`stageStep.${step.label}`)}
                  </Typography>
                );
              })}
            </Box>
          ) : (
            <Box sx={{ ml: 1.5, position: "relative", height: axisHeight, minWidth: 120 }}>
              {steps.map((step, index) => {
                const isActive = index === activeIndex;
                const position = `${(index / segments) * 100}%`;
                return (
                  <Typography
                    key={`vlabel-${step.id}`}
                    variant="body"
                    sx={{
                      position: "absolute",
                      top: position,
                      transform: "translateY(-50%)",
                      fontWeight: isActive ? 700 : 500,
                      textDecoration: isActive ? "underline" : "none",
                    }}
                  >
                    {translateKey(`stageStep.${step.label}`)}
                  </Typography>
                );
              })}
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}
