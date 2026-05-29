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

import Chip from "@mui/material/Chip";
import { useTheme } from "@mui/material/styles";

export type SkillLevel = "osaamista" | "jonkinVerran" | "eiTunnistettu";
export function SkillLevelChip({ level }: { level: SkillLevel }) {
  const theme = useTheme();
  const labelMap: Record<SkillLevel, string> = {
    osaamista: "Osaamista",
    jonkinVerran: "Jonkin verran",
    eiTunnistettu: "Ei tunnistettu",
  };
  const background = theme.palette.invariants[level];
  const color = "#FFFFFF";
  return (
    <Chip
      label={labelMap[level]}
      size="small"
      sx={{
        bgcolor: background,
        color,
        fontWeight: 600,
      }}
    />
  );
}
