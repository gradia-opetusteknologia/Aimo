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

import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import { useTheme } from "@mui/material/styles";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PIN_THRESHOLD_QUERY } from "~/theme/createAppTheme";
import { useTopBar } from "./topbar.context";

const TOOLBAR_HEIGHT = { handheld: 48, desktop: 56 };
export function TopBar({
  left,
  logoSrc,
  backgroundColor,
  textColor,
}: {
  left?: ReactNode;
  logoSrc?: string;
  backgroundColor?: string;
  textColor?: string;
}) {
  const { title, actions } = useTopBar();
  const theme = useTheme();
  const { t } = useTranslation();
  const belowPinThreshold = useMediaQuery(PIN_THRESHOLD_QUERY);
  return (
    <AppBar
      id="app-topbar"
      aria-label={t("nav.banner") as string}
      position={belowPinThreshold ? "static" : "sticky"}
      elevation={0}
      sx={{
        borderBottom: "none",
        boxShadow: "0px 4px 4px rgba(0,0,0,0.25)",
        backgroundColor: backgroundColor ?? theme.palette.primary.main,
        color: textColor ?? theme.palette.primary.contrastText,
      }}
    >
      <Toolbar
        variant="dense"
        disableGutters
        sx={{
          minHeight: TOOLBAR_HEIGHT,
          px: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", minWidth: 40 }}>{left ?? actions}</Box>
        <Typography
          component="div"
          align="center"
          color="inherit"
          sx={{
            flex: 1,
            px: 2,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontSize: { handheld: 16, desktop: 20 },
            fontWeight: 400,
            textAlign: "center",
          }}
        >
          {title}
        </Typography>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            minWidth: 40,
            justifyContent: "flex-end",
          }}
        >
          {logoSrc && (
            <Box
              component="img"
              src={logoSrc}
              alt="Logo"
              sx={{
                height: {
                  handheld: TOOLBAR_HEIGHT.handheld - 16,
                  desktop: TOOLBAR_HEIGHT.desktop - 12,
                },
              }}
            />
          )}
        </Box>
      </Toolbar>
    </AppBar>
  );
}
