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
  Button,
  Container,
  Divider,
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

type SurveyLang = "fi" | "sv" | "en";

const SURVEY_LANG_OPTIONS: ReadonlyArray<{ code: SurveyLang; label: string }> = [
  { code: "fi", label: "Suomeksi" },
  { code: "sv", label: "På svenska" },
  { code: "en", label: "In English" },
];

/** Nykyinen UI-kieli `i18n.language`:sta; tuntematon arvo putoaa `fi`:hin. */
function uiKielesta(language: string | undefined): SurveyLang {
  const koodi = (language || "fi").slice(0, 2);
  return koodi === "sv" || koodi === "en" ? koodi : "fi";
}

export type AloitaKyselyViewProps = {
  /**
   * Klik "Aloita" — välittää valitun **kyselyn ja raportin** kielen.
   * HUOM: tämä valinta on erillinen sovelluksen UI-kielestä.
   * UI-kieli muutetaan vain Aloitus-sivulla tai yläpalkin käyttäjävalikossa.
   */
  onAloita: (surveyLanguage: SurveyLang) => void;
  /**
   * Esivalittu kieli: käyttäjän tallennettu `kysely_kieli` (erillinen
   * UI-kielestä). Jos `undefined`, käytetään nykyistä UI-kieltä oletuksena.
   */
  defaultLanguage?: SurveyLang;
};

/**
 * Kyselyn aloitusnäkymä.
 * Käyttää uudelleen [tietoja.p1..p4] -käännösavaimia neljään kappaleeseen.
 * Kielivalinta tällä sivulla koskee **kyselyä ja raporttia**, ei UI-lokaalia
 * Valinta lukittuu vasta "Aloita"-painalluksessa.
 */
export default function AloitaKyselyView({ onAloita, defaultLanguage }: AloitaKyselyViewProps) {
  const { t, i18n } = useTranslation();
  // Oletuksena käyttäjän tallennettu `kysely_kieli` (defaultLanguage);
  // jos sitä ei ole, ehdotetaan nykyistä UI-kieltä. Valinnan muuttaminen täällä
  // EI saa muuttaa UI-kieltä — tila on puhtaasti paikallinen.
  const uiKieli = uiKielesta(i18n.language);
  const [surveyLanguage, setSurveyLanguage] = useState<SurveyLang>(defaultLanguage ?? uiKieli);
  const onValinnutItse = useRef(false);

  // Ilman tallennettua `kysely_kieli`:ä esivalinta seuraa UI-kieltä myös silloin
  // kun kieli vaihdetaan yläpalkin käyttäjävalikosta tämän sivun ollessa auki:
  // pelkkä `useState`-alkuarvo jäisi ensimmäisen renderöinnin kieleen, vaikka
  // muu sivu kääntyisi. Tallennettu oletus ja käyttäjän oma valinta voittavat
  // aina, joten kumpaakaan ei ylikirjoiteta.
  useEffect(() => {
    if (defaultLanguage || onValinnutItse.current) return;
    setSurveyLanguage(uiKieli);
  }, [defaultLanguage, uiKieli]);

  return (
    <Container
      maxWidth="md"
      sx={{
        py: { handheld: 2, desktop: 4 },
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minHeight: 0,
      }}
    >
      <Stack spacing={4} sx={{ maxWidth: 854, mx: "auto", width: "100%" }}>
        <Typography variant="subPageTitle" component="h1">
          {t("aloitaKysely.title")}
        </Typography>

        <Stack spacing={3}>
          <Typography variant="body">{t("tietoja.p1")}</Typography>
          <Typography variant="body">{t("tietoja.p2")}</Typography>
          <Typography variant="body">{t("tietoja.p3")}</Typography>
          <Typography variant="body">{t("tietoja.p4")}</Typography>
        </Stack>

        <Divider />

        <FormControl component="fieldset">
          <FormLabel
            component="legend"
            sx={(theme) => ({
              ...theme.typography.h4,
              color: theme.palette.text.primary,
              mb: 1,
              "&.Mui-focused": { color: theme.palette.text.primary },
            })}
          >
            {t("aloitaKysely.languageHeading")}
          </FormLabel>
          <Typography variant="body" sx={{ color: "text.secondary", mb: 2 }}>
            {t("aloitaKysely.lockWarning")}
          </Typography>
          <RadioGroup
            aria-label={t("aloitaKysely.languageHeading")}
            name="kysely-kieli"
            value={surveyLanguage}
            onChange={(e) => {
              onValinnutItse.current = true;
              setSurveyLanguage(e.target.value as SurveyLang);
            }}
            sx={{ gap: { handheld: 0.5, desktop: 1 } }}
          >
            {SURVEY_LANG_OPTIONS.map((opt) => (
              <FormControlLabel
                key={opt.code}
                value={opt.code}
                control={<Radio />}
                label={<span lang={opt.code}>{opt.label}</span>}
              />
            ))}
          </RadioGroup>
        </FormControl>

        <Box sx={{ display: "flex", justifyContent: "center", pt: 1 }}>
          <Button
            variant="contained"
            size="large"
            onClick={() => onAloita(surveyLanguage)}
            aria-label={t("aloitaKysely.start")}
          >
            {t("aloitaKysely.start")}
          </Button>
        </Box>
      </Stack>
    </Container>
  );
}
