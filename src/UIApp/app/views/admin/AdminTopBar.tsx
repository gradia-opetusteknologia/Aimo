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
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import UserMenu from "~/components/UserMenu";

/**
 * Hallintapaneelin yläpalkki: keskitetty otsikko sekä
 * oikealla kirjautuneen käyttäjän valikko (`UserMenu`, sisältää kielen vaihdon
 * fi/sv/en ja uloskirjautumisen). Värit tulevat kiinteästä hallintateemasta.
 */
export default function AdminTopBar({ upn }: { upn: string }) {
  const { t } = useTranslation();
  return (
    <AppBar
      position="static"
      elevation={0}
      sx={{
        bgcolor: "background.paper",
        color: "text.primary",
        borderBottom: "1px solid",
        borderColor: "outlineVariant",
      }}
    >
      <Toolbar
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}
      >
        <Box sx={{ flex: 1, minWidth: 40 }} />
        <Typography
          component="div"
          sx={{
            flex: "0 1 auto",
            textAlign: "center",
            fontSize: { handheld: 16, desktop: 20 },
            fontWeight: 500,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {t("admin.topbar.title")}
        </Typography>
        <Box sx={{ flex: 1, display: "flex", justifyContent: "flex-end", minWidth: 40 }}>
          <UserMenu upn={upn} />
        </Box>
      </Toolbar>
    </AppBar>
  );
}
