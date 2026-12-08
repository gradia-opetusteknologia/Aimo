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
  const translateKey = (key: string): string => t(key);
  const steps = stage.steps.map((label, idx) => ({ id: String(idx), label }));
  const activeIndex = stage.stepIndex ?? 0;
  const emphasize = stage.emphasizeActiveLabel !== false;
  const minStepHeight = 50;
  const toolbarMinHeight = theme.mixins.toolbar?.minHeight;
  const toolbarHeight = typeof toolbarMinHeight === "number" ? toolbarMinHeight : 64;
  const dotSize = 16;
  const dotRadius = dotSize / 2;
  const isLastStep = activeIndex === steps.length - 1;
  const hasTail = stage.stageIndex === 1 || stage.stageIndex === stage.stageCount;
  const tailLength = minStepHeight;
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
            flexDirection: "column",
            alignItems: "flex-start",
            boxSizing: "border-box",
            width: "100%",
          }}
        >
          {steps.map((step, index) => {
            const isActive = index === activeIndex;
            const isCompleted = index < activeIndex;
            const isLast = index === steps.length - 1;
            const showConnector = !isLast;
            const connectorFill =
              index < activeIndex ? 1 : index === activeIndex && !isLastStep ? 0.3 : 0;
            const labelText = translateStepLabels
              ? translateKey(`stageStep.${step.label}`)
              : step.label;
            return (
              <Box
                key={step.id}
                sx={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "flex-start",
                  minHeight: isLast
                    ? hasTail
                      ? `${dotSize + tailLength}px`
                      : undefined
                    : `${minStepHeight}px`,
                  width: "100%",
                }}
              >
                <Box
                  role="presentation"
                  sx={{
                    position: "relative",
                    width: 4,
                    ml: 2,
                    mr: 2,
                    flexShrink: 0,
                    alignSelf: "stretch",
                    overflow: "visible",
                  }}
                >
                  {showConnector && (
                    <Box
                      sx={{
                        position: "absolute",
                        left: 0,
                        top: `${dotRadius}px`,
                        bottom: `-${dotRadius}px`,
                        width: "100%",
                        borderRadius: 2,
                        bgcolor: (t) => t.palette.secondaryContainer,
                        overflow: "hidden",
                      }}
                    >
                      {connectorFill > 0 && (
                        <Box
                          sx={{
                            position: "absolute",
                            left: 0,
                            top: 0,
                            width: "100%",
                            height: `${connectorFill * 100}%`,
                            bgcolor: "primary.main",
                            borderRadius: 2,
                            transition: "all 250ms ease",
                          }}
                        />
                      )}
                    </Box>
                  )}

                  {isLast && hasTail && (
                    <Box
                      sx={{
                        position: "absolute",
                        left: 0,
                        top: `${dotSize}px`,
                        width: "100%",
                        height: `${tailLength}px`,
                        bgcolor: (t) => t.palette.secondaryContainer,
                        borderRadius: 2,
                      }}
                    >
                      {(stage.completeToNext || isLastStep) && (
                        <Box
                          sx={{
                            position: "absolute",
                            left: 0,
                            top: 0,
                            width: "100%",
                            height: stage.completeToNext ? "100%" : "30%",
                            bgcolor: "primary.main",
                            borderRadius: 2,
                          }}
                        />
                      )}
                    </Box>
                  )}

                  <Box
                    sx={{
                      position: "relative",
                      zIndex: 1,
                      width: dotSize,
                      height: dotSize,
                      ml: `${-(dotSize - 4) / 2}px`,
                      borderRadius: "50%",
                      bgcolor: (t) =>
                        isCompleted || isActive
                          ? t.palette.primary.main
                          : t.palette.secondaryContainer,
                    }}
                  />
                </Box>

                <Typography
                  component="span"
                  variant="body"
                  aria-current={isActive ? "step" : undefined}
                  sx={{
                    display: "block",
                    position: "relative",
                    ml: 1.5,
                    fontWeight: isActive && emphasize ? 700 : 500,
                    textDecoration: isActive && emphasize ? "underline" : "none",
                    lineHeight: 1.1,
                    maxWidth: 140,
                    minWidth: 120,
                    wordBreak: "break-word",
                    pb: isLast ? 0 : 1,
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
              </Box>
            );
          })}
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
