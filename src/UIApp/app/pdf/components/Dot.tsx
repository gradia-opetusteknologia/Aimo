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

import { Circle, Svg } from "@react-pdf/renderer";
import {
  DOT_CY_PDF,
  DOT_HEIGHT_PDF,
  DOT_RADIUS_PDF,
  DOT_WIDTH_PDF,
  getPdfTheme,
  LEFT_DOT_CX_PDF,
  RIGHT_DOT_CX_PDF,
} from "./PdfStyles";

export const DoubleDot = ({ label }: { label?: string }) => {
  const { colors } = getPdfTheme();
  return (
    <Svg
      width={DOT_WIDTH_PDF}
      height={DOT_HEIGHT_PDF}
      style={{ marginRight: 6 }}
      aria-label={label}
    >
      <Circle
        cx={LEFT_DOT_CX_PDF}
        cy={DOT_CY_PDF}
        r={DOT_RADIUS_PDF}
        fill={colors.dotFilled}
        stroke={colors.border}
        strokeWidth={0.6}
      />
      <Circle
        cx={RIGHT_DOT_CX_PDF}
        cy={DOT_CY_PDF}
        r={DOT_RADIUS_PDF}
        fill={colors.dotFilled}
        stroke={colors.border}
        strokeWidth={0.6}
      />
    </Svg>
  );
};
export const Dot = ({ label }: { label?: string }) => {
  const { colors } = getPdfTheme();
  return (
    <Svg
      width={DOT_WIDTH_PDF}
      height={DOT_HEIGHT_PDF}
      style={{ marginRight: 6 }}
      aria-label={label}
    >
      <Circle
        cx={RIGHT_DOT_CX_PDF}
        cy={DOT_CY_PDF}
        r={DOT_RADIUS_PDF}
        fill={colors.dotFilled}
        stroke={colors.border}
        strokeWidth={0.6}
      />
    </Svg>
  );
};
export const OutlineDot = ({ label }: { label?: string }) => {
  const { colors } = getPdfTheme();
  return (
    <Svg
      width={DOT_WIDTH_PDF}
      height={DOT_HEIGHT_PDF}
      style={{ marginRight: 6 }}
      aria-label={label}
    >
      <Circle
        cx={RIGHT_DOT_CX_PDF}
        cy={DOT_CY_PDF}
        r={DOT_RADIUS_PDF}
        fill={colors.dotOutline}
        stroke={colors.border}
        strokeWidth={1.2}
      />
    </Svg>
  );
};
