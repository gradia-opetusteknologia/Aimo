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

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { clientFetch } from "~/api/fetchUtils";
import LanguageSelector from "~/components/language.selector";
import type { ViewProps } from "~/types/view.props";

let lastSelectedLanguage: string | undefined;
export default function AloitusView({ onStart }: ViewProps) {
  const { i18n } = useTranslation();
  const [language, setLanguage] = useState<string | undefined>(() => lastSelectedLanguage);
  const handleLanguageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedLanguage = event.target.value;
    setLanguage(selectedLanguage);
    lastSelectedLanguage = selectedLanguage;
    try {
      await clientFetch(`/api/set-locale`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lng: selectedLanguage }),
      });
    } catch {}
    try {
      await i18n.changeLanguage(selectedLanguage);
    } catch {}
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
      <Stack
        spacing={6}
        alignItems="center"
        justifyContent="center"
        sx={{ width: "100%", flex: 1 }}
      >
        <Box sx={{ textAlign: "left" }}>
          <Typography variant="mainPageTitle" component="h1" align="center" gutterBottom>
            {"Aimo – AI Mä osaan! "}
          </Typography>
          <Typography
            lang="fi"
            sx={{
              mt: 3,
              color: !language || language === "fi" ? "text.primary" : "text.disabled",
              opacity: !language || language === "fi" ? 1 : 0.6,
              transition: "color 200ms ease-out, opacity 200ms ease-out",
            }}
          >
            Tervetuloa käyttämään Aimo-sovellusta! Aimon avulla voit selvittää, mitä aiempaa
            osaamista sinulla on ja miten osaaminen liittyy nyt aloittamaasi tutkintoon. Aloita
            valitsemalla kieli.
          </Typography>
          <Typography
            lang="sv"
            sx={{
              mt: 1,
              color: !language || language === "sv" ? "text.primary" : "text.disabled",
              opacity: !language || language === "sv" ? 1 : 0.6,
              transition: "color 200ms ease-out, opacity 200ms ease-out",
            }}
          >
            Välkommen att använda Aimo-applikationen! Med hjälp av Aimo kan du ta reda på vilken
            tidigare kompetens du har och hur kompetensen relaterar till den examen du nu inleder.
            Börja med att välja språk.
          </Typography>
          <Typography
            lang="en"
            sx={{
              mt: 1,
              color: !language || language === "en" ? "text.primary" : "text.disabled",
              opacity: !language || language === "en" ? 1 : 0.6,
              transition: "color 200ms ease-out, opacity 200ms ease-out",
            }}
          >
            Welcome to the Aimo application! With Aimo, you can find out what prior competence you
            have and how that competence relates to the qualification you are now starting. Start by
            selecting a language.
          </Typography>
        </Box>

        <Box sx={{ display: "flex", justifyContent: "center" }}>
          <LanguageSelector value={language} onLanguageChange={handleLanguageChange} />
        </Box>

        <Box textAlign="center">
          <Button
            disabled={!language}
            variant="contained"
            size="large"
            onClick={onStart}
            aria-label={i18n.t("nav.next")}
          >
            <ArrowForwardIcon />
          </Button>
        </Box>
      </Stack>
    </Container>
  );
}
