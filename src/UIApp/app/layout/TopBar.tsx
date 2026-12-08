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

import AdminPanelSettingsOutlined from "@mui/icons-material/AdminPanelSettingsOutlined";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import { useTheme } from "@mui/material/styles";
import Toolbar from "@mui/material/Toolbar";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import UserMenu from "~/components/UserMenu";
import { PIN_THRESHOLD_QUERY } from "~/theme/createAppTheme";
import { useTopBar } from "./topbar.context";

const TOOLBAR_HEIGHT = { handheld: 48, desktop: 56 };
export function TopBar({
  left,
  logoSrc,
  backgroundColor,
  textColor,
  adminLinkHref,
  upn,
}: {
  left?: ReactNode;
  logoSrc?: string;
  backgroundColor?: string;
  textColor?: string;
  /**
   * Hallintakäyttöliittymän osoite. Annetaan VAIN pääkäyttäjille (päätös
   * tehdään palvelinpuolen root-loaderissa). Kun arvo on annettu,
   * yläpalkkiin renderöidään linkki, joka avautuu uuteen välilehteen.
   */
  adminLinkHref?: string;
  /**
   * Kirjautuneen käyttäjän `EntraUpn`. Tulee juuriloaderista (SSR),
   * jotta käyttäjävalikko renderöityy heti palvelinpuolella ilman viivettä.
   */
  upn?: string;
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
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", minWidth: 40, zIndex: 1 }}>
          {left ?? actions}
        </Box>
        {/* Otsikko ankkuroidaan absoluuttisesti yläpalkin todelliseen keskikohtaan,
            jotta "Aimo" pysyy aina keskellä riippumatta vasemman/oikean reunan
            toimintojen leveydestä. Sivutoiminnot virtaavat reunoihin tämän alla. */}
        <Typography
          component="div"
          color="inherit"
          sx={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            maxWidth: { handheld: "60%", desktop: "70%" },
            px: 2,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontSize: { handheld: 16, desktop: 20 },
            fontWeight: 400,
            textAlign: "center",
            pointerEvents: "none",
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
            zIndex: 1,
          }}
        >
          {adminLinkHref && (
            <Tooltip title={t("nav.adminLink") as string}>
              <IconButton
                component="a"
                href={adminLinkHref}
                target="_blank"
                rel="noopener noreferrer"
                color="inherit"
                size="small"
                aria-label={t("nav.adminLink") as string}
              >
                <AdminPanelSettingsOutlined />
              </IconButton>
            </Tooltip>
          )}
          {upn && <UserMenu upn={upn} />}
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
