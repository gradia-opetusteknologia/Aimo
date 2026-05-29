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

import { Box, Tooltip, useTheme } from "@mui/material";
import type React from "react";
import { OSTU_DOT_GEOMETRY } from "../../theme/theme.tokens";

export interface SkillDotProps {
  color?: string;
  borderColor?: string;
  label?: string;
}
const SvgBase = ({ children, label }: { children: React.ReactNode; label?: string }) => (
  <Tooltip title={label || ""} disableHoverListener={!label}>
    <Box
      component="svg"
      width={OSTU_DOT_GEOMETRY.width}
      height={OSTU_DOT_GEOMETRY.height}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={!label}
      sx={{
        display: "inline-block",
        cursor: label ? "help" : "default",
      }}
    >
      {children}
    </Box>
  </Tooltip>
);
export const DoubleDot = ({ color, borderColor, label }: SkillDotProps) => {
  const theme = useTheme();
  const fill = color || (theme.palette as any).invariants?.osaamista || theme.palette.primary.main;
  const stroke = borderColor || theme.palette.outlineVariant || "#C0C7CD";
  return (
    <SvgBase label={label}>
      <circle
        cx={OSTU_DOT_GEOMETRY.leftCx}
        cy={OSTU_DOT_GEOMETRY.cy}
        r={OSTU_DOT_GEOMETRY.radius}
        fill={fill}
        stroke={stroke}
        strokeWidth={0.6}
      />
      <circle
        cx={OSTU_DOT_GEOMETRY.rightCx}
        cy={OSTU_DOT_GEOMETRY.cy}
        r={OSTU_DOT_GEOMETRY.radius}
        fill={fill}
        stroke={stroke}
        strokeWidth={0.6}
      />
    </SvgBase>
  );
};
export const Dot = ({ color, borderColor, label }: SkillDotProps) => {
  const theme = useTheme();
  const fill =
    color || (theme.palette as any).invariants?.jonkinVerran || theme.palette.primary.main;
  const stroke = borderColor || theme.palette.outlineVariant || "#C0C7CD";
  return (
    <SvgBase label={label}>
      <circle
        cx={OSTU_DOT_GEOMETRY.rightCx}
        cy={OSTU_DOT_GEOMETRY.cy}
        r={OSTU_DOT_GEOMETRY.radius}
        fill={fill}
        stroke={stroke}
        strokeWidth={0.6}
      />
    </SvgBase>
  );
};
export const OutlineDot = ({ color, borderColor, label }: SkillDotProps) => {
  const theme = useTheme();
  const fill = color || "#FFFFFF";
  const stroke = borderColor || theme.palette.outlineVariant || "#C0C7CD";
  return (
    <SvgBase label={label}>
      <circle
        cx={OSTU_DOT_GEOMETRY.rightCx}
        cy={OSTU_DOT_GEOMETRY.cy}
        r={OSTU_DOT_GEOMETRY.radius}
        fill={fill}
        stroke={stroke}
        strokeWidth={1.2}
      />
    </SvgBase>
  );
};
