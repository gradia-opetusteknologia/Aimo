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

import CheckIcon from "@mui/icons-material/Check";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LogoutIcon from "@mui/icons-material/Logout";
import {
  Box,
  Button,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { tallennaKieli } from "~/i18n/tallennaKieli";

type LangOption = { code: "fi" | "sv" | "en"; label: string };

const LANG_OPTIONS: LangOption[] = [
  { code: "fi", label: "Suomeksi" },
  { code: "sv", label: "På svenska" },
  { code: "en", label: "In English" },
];

export type UserMenuProps = {
  upn: string;
};

export default function UserMenu({ upn }: UserMenuProps) {
  const { t, i18n } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  const handleOpen = (e: React.MouseEvent<HTMLElement>) => setAnchorEl(e.currentTarget);
  const handleClose = () => setAnchorEl(null);

  const handleLanguageChange = async (code: LangOption["code"]) => {
    handleClose();
    if (code === (i18n.language || "fi").slice(0, 2)) return;
    // Vaihda UI-kieli heti (yksi totuuden lähde: `i18n.language`), jolloin sekä
    // tämä valikko että Aloitus-sivun valitsin päivittyvät synkassa. Sama
    // logiikka kuin AloitusView:ssa.
    try {
      await i18n.changeLanguage(code);
    } catch {}
    // Persistoi `aimo_users.ui_kieli`:in (kohde oletuksena "ui") best-effort;
    // verkkokutsu ei estä UI:n päivittymistä — kieli on jo vaihdettu yllä.
    // Loadereita EI revalidoida: sivun sisältö kääntyy i18n:stä ja Omat tiedot
    // -korttien nimet resolvoidaan selaimessa (ks. aloitus.view.tsx).
    void tallennaKieli(code);
  };

  const handleLogout = () => {
    handleClose();
    // Ohjaa palvelinpuolen uloskirjautumisreitille, joka redirectaa
    // konfiguroituun `AIMO_LOGOUT_URL`:iin (oletus `/.auth/logout`).
    if (typeof window !== "undefined") {
      window.location.assign("/logout");
    }
  };

  const currentLang = (i18n.language || "fi").slice(0, 2) as LangOption["code"];

  return (
    <>
      <Button
        variant="text"
        color="inherit"
        onClick={handleOpen}
        endIcon={<ExpandMoreIcon />}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("userMenu.openMenu")}
        sx={{
          textTransform: "none",
          color: "inherit",
          px: 1,
          maxWidth: { handheld: 180, desktop: 360 },
        }}
      >
        <Typography
          component="span"
          variant="h4"
          sx={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            color: "inherit",
            fontWeight: 500,
          }}
        >
          {upn}
        </Typography>
      </Button>
      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        slotProps={{ paper: { sx: { mt: 1, minWidth: 220 } } }}
      >
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="h5" sx={{ color: "text.secondary" }}>
            {t("userMenu.languageHeading")}
          </Typography>
        </Box>
        {LANG_OPTIONS.map((opt) => (
          <MenuItem
            key={opt.code}
            selected={opt.code === currentLang}
            onClick={() => handleLanguageChange(opt.code)}
          >
            <ListItemIcon>
              {opt.code === currentLang ? <CheckIcon fontSize="small" /> : null}
            </ListItemIcon>
            <ListItemText primary={<span lang={opt.code}>{opt.label}</span>} />
          </MenuItem>
        ))}
        <Divider />
        <MenuItem onClick={handleLogout}>
          <ListItemIcon>
            <LogoutIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={t("userMenu.logout")} />
        </MenuItem>
      </Menu>
    </>
  );
}
