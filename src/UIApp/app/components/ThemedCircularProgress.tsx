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
  Box,
  CircularProgress,
  type CircularProgressProps,
  circularProgressClasses,
} from "@mui/material";

export function ThemedCircularProgress(props: CircularProgressProps) {
  return (
    <Box sx={{ py: "2rem" }}>
      <CircularProgress
        variant="indeterminate"
        disableShrink
        enableTrackSlot
        sx={(theme) => ({
          color: theme.palette.primary.main,
          animationDuration: "1000ms",
          width: "4rem !important",
          height: "4rem !important",
          "@media (min-width: 1200px)": {
            width: "7.75rem !important",
            height: "7.75rem !important",
          },
          [`& .${circularProgressClasses.circle}`]: {
            strokeLinecap: "round",
          },
          [`& .${circularProgressClasses.track}`]: {
            opacity: 0.1,
            stroke: theme.palette.secondary.main,
          },
        })}
        thickness={4}
        {...props}
      />
    </Box>
  );
}
