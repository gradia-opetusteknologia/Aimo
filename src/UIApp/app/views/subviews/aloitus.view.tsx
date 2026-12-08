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
import {
  Box,
  Button,
  Container,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { MOCK_ENTRA_UPN } from "~/auth/mockUser";
import { tallennaKieli } from "~/i18n/tallennaKieli";
import type { ViewProps } from "~/types/view.props";

type Lang = "fi" | "sv" | "en";

const LANG_OPTIONS: ReadonlyArray<{ code: Lang; label: string }> = [
  { code: "fi", label: "Suomeksi" },
  { code: "sv", label: "På svenska" },
  { code: "en", label: "In English" },
];

export default function AloitusView({ onStart, upn }: ViewProps & { upn?: string }) {
  const { t, i18n } = useTranslation();
  // UI-kielen ainoa totuuden lähde on `i18n.language` (joka pohjautuu
  // tallennettuun `aimo_users.ui_kieli`:in). Johdetaan valitsimen tila
  // suoraan siitä — EI erillisestä paikallisesta tilasta — jotta tämä valitsin
  // ja yläpalkin käyttäjävalikko (UserMenu) pysyvät aina synkassa. Molemmat
  // ovat UI-kielen valintoja; kyselyn/raportin kieli valitaan vain wizardissa.
  const language = (i18n.language || "fi").slice(0, 2) as Lang;

  const handleLanguageChange = async (
    _event: React.MouseEvent<HTMLElement>,
    nextLang: Lang | null,
  ) => {
    if (!nextLang || nextLang === language) return;
    // Vaihda UI-kieli heti: `i18n.changeLanguage` laukaisee `languageChanged`-
    // tapahtuman, jolloin `useTranslation` re-renderöi sekä tämän valitsimen
    // että UserMenun samaan kieleen (synkka).
    try {
      await i18n.changeLanguage(nextLang);
    } catch {}
    // Persistoi `aimo_users.ui_kieli`:in (kohde oletuksena "ui") best-effort —
    // verkkokutsu ei saa estää UI:n päivittymistä eikä jumittaa, jos backend on
    // hidas/saavuttamaton. Loadereita EI revalidoida: kaikki näkyvä sisältö
    // kääntyy `i18n.changeLanguage`-kutsusta, ja Omat tiedot -korttien nimet
    // resolvoidaan selaimessa `LocalizedString`-arvoista (ks. home.tsx-loader).
    // Revalidointi hakisi turhaan koko alkutilan (istunto/raportti/tutkinnot)
    // jokaisella kielen vaihdolla.
    void tallennaKieli(nextLang);
  };

  return (
    <Container
      maxWidth="md"
      sx={{
        py: 1,
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minHeight: 0,
      }}
    >
      <Box
        sx={{
          display: "flex",
          justifyContent: "center",
          pt: { handheld: 2, desktop: 3 },
        }}
      >
        <ToggleButtonGroup
          exclusive
          value={language}
          onChange={handleLanguageChange}
          aria-label={t("aloitus.languageGroupLabel")}
          size="small"
          sx={(theme) => ({
            // M3 segmented button -tyyli: pyöristetyt päät, ohut outline, valitulla
            // segmentillä secondary-container-tausta + check-ikoni.
            "& .MuiToggleButton-root": {
              textTransform: "none",
              borderColor: theme.palette.divider,
              color: theme.palette.text.primary,
              fontWeight: 500,
              px: 2,
              py: 0.75,
              "&.Mui-selected": {
                backgroundColor: theme.palette.secondaryContainer,
                color: theme.palette.onSecondaryContainer,
                "&:hover": {
                  backgroundColor: theme.palette.secondaryContainer,
                },
              },
            },
            "& .MuiToggleButtonGroup-firstButton": {
              borderTopLeftRadius: 100,
              borderBottomLeftRadius: 100,
            },
            "& .MuiToggleButtonGroup-lastButton": {
              borderTopRightRadius: 100,
              borderBottomRightRadius: 100,
            },
          })}
        >
          {LANG_OPTIONS.map((opt) => (
            <ToggleButton key={opt.code} value={opt.code} lang={opt.code}>
              {language === opt.code && <CheckIcon fontSize="small" sx={{ mr: 0.75 }} />}
              {opt.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>

      <Stack
        spacing={6}
        alignItems="center"
        justifyContent="center"
        sx={{ width: "100%", flex: 1 }}
      >
        <Stack spacing={4} sx={{ maxWidth: 654, width: "100%", textAlign: "left" }}>
          <Typography variant="mainPageTitle" component="h1" lang={language}>
            {t("aloitus.title")}
          </Typography>

          <Typography variant="body" lang={language}>
            {t("aloitus.welcome")}
          </Typography>

          <Box lang={language}>
            <Typography variant="bodyEmphasized">{t("aloitus.upnIntro")}</Typography>
            <Typography variant="bodyEmphasized">{upn || MOCK_ENTRA_UPN}</Typography>
          </Box>
        </Stack>

        <Box>
          <Button
            variant="contained"
            size="large"
            onClick={onStart}
            sx={{ borderRadius: 100, px: { handheld: 5, desktop: 6 } }}
            aria-label={t("aloitus.continue")}
            lang={language}
          >
            {t("aloitus.continue")}
          </Button>
        </Box>
      </Stack>
    </Container>
  );
}
