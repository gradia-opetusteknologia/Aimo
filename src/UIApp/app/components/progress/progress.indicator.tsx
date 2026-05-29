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

export type IndicatorStage = {
  stageIndex: number;
  stageCount: number;
  stageTitle: string;
  steps: string[];
  stepIndex: number;
  emphasizeActiveLabel?: boolean;
  completeToNext?: boolean;
};
export type ProgressIndicatorProps = {
  stage: IndicatorStage;
  sx?: SxProps<Theme>;
  allStageTitles?: string[];
  translateStepLabels?: boolean;
};
export default function ProgressIndicator({
  stage,
  sx,
  allStageTitles,
  translateStepLabels = true,
}: ProgressIndicatorProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const translateKey = (key: string): string => t(key as any);
  const steps = stage.steps.map((label, idx) => ({ id: String(idx), label }));
  const activeIndex = stage.stepIndex ?? 0;
  const emphasize = stage.emphasizeActiveLabel !== false;
  const segments = Math.max(1, steps.length - 1);
  const stepHeight = 50;
  const axisHeight = segments * stepHeight;
  const toolbarHeight = (theme.mixins.toolbar as any)?.minHeight ?? 64;
  const dotSize = 16;
  const dotRadius = dotSize / 2;
  const segmentPx = stepHeight;
  const isLastStep = activeIndex === steps.length - 1;
  const fixedStepProgress = isLastStep ? 0 : 0.3;
  const verticalTrackTop = dotRadius;
  const verticalTrackHeight = axisHeight - 2 * dotRadius;
  const activeFillHeightPx = Math.max(
    0,
    Math.min(verticalTrackHeight, (activeIndex + fixedStepProgress) * segmentPx - verticalTrackTop),
  );
  const tailLength = axisHeight / segments;
  const hasTail = stage.stageIndex === 1 || stage.stageIndex === stage.stageCount;
  const verticalContainerHeight = axisHeight + 30 + (hasTail ? tailLength + dotRadius + 4 : 0);
  return (
    <Box
      component="nav"
      aria-label={t("nav.progress_indicator") as string}
      sx={{
        position: "fixed",
        top: toolbarHeight + 16,
        left: theme.spacing(2),
        zIndex: theme.zIndex.appBar - 1,
        display: { handheld: "none", desktop: "block" },
        ...sx,
      }}
    >
      <Box sx={{ pl: `${dotRadius}px` }}>
        {allStageTitles && allStageTitles.length >= 2 ? (
          stage.stageIndex === 1 ? (
            <Typography component="div" variant="h4" sx={{ fontWeight: 700, mb: 2 }}>
              {`1. ${translateKey(`stage.${allStageTitles[0]}`)}`}
              <Box
                component="span"
                sx={{
                  position: "absolute",
                  width: 1,
                  height: 1,
                  padding: 0,
                  margin: -1,
                  overflow: "hidden",
                  clip: "rect(0, 0, 0, 0)",
                  whiteSpace: "nowrap",
                  border: 0,
                }}
              >
                {` (${t("status.in_progress")})`}
              </Box>
            </Typography>
          ) : (
            <>
              <Typography component="div" variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>
                {`1. ${translateKey(`stage.${allStageTitles[0]}`)}`}{" "}
                <span aria-hidden="true">✓</span>
                <Box
                  component="span"
                  sx={{
                    position: "absolute",
                    width: 1,
                    height: 1,
                    padding: 0,
                    margin: -1,
                    overflow: "hidden",
                    clip: "rect(0, 0, 0, 0)",
                    whiteSpace: "nowrap",
                    border: 0,
                  }}
                >
                  {` (${t("status.completed")})`}
                </Box>
              </Typography>
              <Typography component="div" variant="h4" sx={{ fontWeight: 700, mb: 2 }}>
                {`2. ${translateKey(`stage.${allStageTitles[1]}`)}`}
                <Box
                  component="span"
                  sx={{
                    position: "absolute",
                    width: 1,
                    height: 1,
                    padding: 0,
                    margin: -1,
                    overflow: "hidden",
                    clip: "rect(0, 0, 0, 0)",
                    whiteSpace: "nowrap",
                    border: 0,
                  }}
                >
                  {` (${t("status.in_progress")})`}
                </Box>
              </Typography>
            </>
          )
        ) : (
          (stage.stageTitle || (stage.stageIndex && stage.stageCount)) && (
            <Typography component="div" variant="h4" sx={{ fontWeight: 700, mb: 2 }}>
              {stage.stageIndex ? `${stage.stageIndex}. ` : ""}
              {translateKey(`stage.${stage.stageTitle}`)}
            </Typography>
          )
        )}

        <Box
          sx={{
            position: "relative",
            display: "flex",
            flexDirection: "row",
            alignItems: "flex-start",
            height: verticalContainerHeight,
            boxSizing: "border-box",
            width: "100%",
          }}
        >
          <Box
            role="presentation"
            sx={{
              position: "relative",
              width: 4,
              height: axisHeight,
              borderRadius: 2,
              mr: 2,
              ml: 2,
              overflow: "visible",
            }}
          >
            <Box
              sx={{
                position: "absolute",
                left: 0,
                borderRadius: 2,
                bgcolor: (t) => (t as any).palette.secondaryContainer,
                top: `${verticalTrackTop}px`,
                height: `${verticalTrackHeight}px`,
                width: "100%",
              }}
            />

            <Box
              sx={{
                position: "absolute",
                left: 0,
                bgcolor: "primary.main",
                borderRadius: 2,
                transition: "all 250ms ease",
                width: "100%",
                top: `${verticalTrackTop}px`,
                height: `${activeFillHeightPx}px`,
              }}
            />

            {steps.map((_, index) => {
              const isActive = index === activeIndex;
              const isCompleted = index < activeIndex;
              const position = `${(index / segments) * 100}%`;
              return (
                <Box
                  key={`dot-${index}`}
                  sx={{
                    position: "absolute",
                    transform: "translate(-50%, -50%)",
                    top: position,
                    left: "50%",
                    width: 16,
                    height: 16,
                    borderRadius: "50%",
                    bgcolor: (t) =>
                      isCompleted || isActive
                        ? (t as any).palette.primary.main
                        : (t as any).palette.secondaryContainer,
                  }}
                />
              );
            })}

            {hasTail && (
              <>
                <Box
                  sx={{
                    position: "absolute",
                    left: 0,
                    bottom: -(tailLength + dotRadius),
                    width: "100%",
                    height: tailLength,
                    bgcolor: (t) => (t as any).palette.secondaryContainer,
                    borderRadius: 2,
                  }}
                />

                {stage.completeToNext && (
                  <Box
                    sx={{
                      position: "absolute",
                      left: 0,
                      bottom: -(tailLength + dotRadius),
                      width: "100%",
                      height: tailLength,
                      bgcolor: "primary.main",
                      borderRadius: 2,
                    }}
                  />
                )}

                {!stage.completeToNext && isLastStep && (
                  <Box
                    sx={{
                      position: "absolute",
                      left: 0,
                      top: `${axisHeight + dotRadius}px`,
                      width: "100%",
                      height: `${0.3 * tailLength}px`,
                      bgcolor: "primary.main",
                      borderRadius: 2,
                    }}
                  />
                )}
              </>
            )}
          </Box>

          <Box sx={{ ml: 1.5, position: "relative", height: axisHeight, minWidth: 120 }}>
            {steps.map((step, index) => {
              const isActive = index === activeIndex;
              const isCompleted = index < activeIndex;
              const position = `${(index / segments) * 100}%`;
              const labelText = translateStepLabels
                ? translateKey(`stageStep.${step.label}`)
                : step.label;
              return (
                <Typography
                  key={`vlabel-${step.id}`}
                  component="span"
                  variant="body"
                  aria-current={isActive ? "step" : undefined}
                  sx={{
                    position: "absolute",
                    top: position,
                    transform: "translateY(-50%)",
                    fontWeight: isActive && emphasize ? 700 : 500,
                    textDecoration: isActive && emphasize ? "underline" : "none",
                    lineHeight: 1.1,
                    maxWidth: 140,
                    wordBreak: "break-word",
                  }}
                >
                  {labelText}
                  <Box
                    component="span"
                    sx={{
                      position: "absolute",
                      width: 1,
                      height: 1,
                      padding: 0,
                      margin: -1,
                      overflow: "hidden",
                      clip: "rect(0, 0, 0, 0)",
                      whiteSpace: "nowrap",
                      border: 0,
                    }}
                  >
                    {` (${isCompleted ? t("status.completed") : isActive ? t("status.in_progress") : t("status.not_started")})`}
                  </Box>
                </Typography>
              );
            })}
          </Box>
        </Box>

        {allStageTitles && stage.stageIndex === 1 && (
          <Typography
            component="div"
            variant="h4"
            sx={{ mt: 0.5, color: "text.secondary", position: "relative", zIndex: 1 }}
          >
            {`2. ${translateKey(`stage.${allStageTitles[1]}`)}`}
            <Box
              component="span"
              sx={{
                position: "absolute",
                width: 1,
                height: 1,
                padding: 0,
                margin: -1,
                overflow: "hidden",
                clip: "rect(0, 0, 0, 0)",
                whiteSpace: "nowrap",
                border: 0,
              }}
            >
              {` (${t("status.not_started")})`}
            </Box>
          </Typography>
        )}
      </Box>
    </Box>
  );
}
