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

import Box from "@mui/material/Box";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { getAdminPathPrefix } from "~/admin/adminPathPrefix";
import { ADMIN_NAV } from "./adminNav";

export const ADMIN_SIDEBAR_WIDTH = 280;

/**
 * Hallintapaneelin vasen navigaatiopalkki. Itemit
 * tulevat `ADMIN_NAV`-listalta; aktiivinen reitti korostetaan täytetyllä
 * pillillä (`secondaryContainer`). TanStackin `Link`-`to` käyttää JULKISTA
 * (ajonaikaista) prefiksiä ("/<prefix>/..."), aivan kuten yläpalkin
 * hallintalinkki: router-rewriten `input`-vaihe kartoittaa sen kiinteään
 * kanoniseen reittiin ("/hallinta/...", ks. `app/router.tsx`). HUOM: `to` EI saa
 * olla kanoninen polku, koska `input` piilottaa suoran "/hallinta"-kutsun
 * etusivulle (→ navigointi kimpoaisi juureen, kun prefiksi ≠ "hallinta").
 */
export default function AdminSidebar() {
  const { t } = useTranslation();
  // Julkinen prefiksi luetaan ajonaikaisesti (SSR: process.env, selain:
  // window-injektio). Vakaa koko sivun eliniän, joten turvallista renderissä.
  const adminPrefix = getAdminPathPrefix();
  return (
    <Box
      component="nav"
      aria-label={t("admin.nav.label") as string}
      sx={{
        width: ADMIN_SIDEBAR_WIDTH,
        flexShrink: 0,
        bgcolor: "surfaceAlt",
        borderRight: "1px solid",
        borderColor: "outlineVariant",
        overflowY: "auto",
      }}
    >
      <List sx={{ py: 2 }}>
        {ADMIN_NAV.map((item) => {
          const Icon = item.icon;
          // TanStackin `Link` lisää aktiiviselle linkille `active`-luokan
          // (`activeProps`), johon alla oleva `&.active`-tyyli pohjautuu.
          // `to` on koottu template-literaalista (item.segment dynaaminen), joten
          // ohitetaan TanStackin staattinen reittityypitys löyhällä propsien castilla.
          const linkProps = {
            component: Link,
            to: `/${adminPrefix}/${item.segment}`,
            activeProps: { className: "active" },
            activeOptions: { exact: true },
            // biome-ignore lint/suspicious/noExplicitAny: dynaaminen `to` (template-literaali) ei sovi TanStackin staattiseen reittityyppiin
          } as any;
          return (
            <ListItemButton
              key={item.segment}
              {...linkProps}
              sx={{
                mx: 1.5,
                my: 0.5,
                borderRadius: 9999,
                color: "text.primary",
                "& .MuiListItemIcon-root": { color: "text.primary", minWidth: 40 },
                "&.active": {
                  bgcolor: "secondaryContainer",
                  color: "onSecondaryContainer",
                  "& .MuiListItemIcon-root": { color: "onSecondaryContainer" },
                },
              }}
            >
              <ListItemIcon>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary={t(item.labelKey)} primaryTypographyProps={{ variant: "h4" }} />
            </ListItemButton>
          );
        })}
      </List>
    </Box>
  );
}
