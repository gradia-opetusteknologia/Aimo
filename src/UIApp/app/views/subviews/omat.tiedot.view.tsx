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

import AddIcon from "@mui/icons-material/Add";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Container,
  Stack,
  Typography,
} from "@mui/material";
import type { Kieli, LocalizedString } from "@ostu/models";
import { resolveLocalizedString } from "@ostu/models";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import ConfirmationDialog from "~/components/dialogs/confirmation.dialog";
import ErrorState from "~/components/ErrorState";

/**
 * UI-tason luonnoksen kuvaus Omat tiedot -näkymän luonnoskorttia varten. Malli on
 * erillinen tietokannan `istunnon_tila`-rakenteesta.
 *
 * Päivämäärät ovat raakoja ISO-merkkijonoja ja muotoillaan vasta tässä
 * näkymässä aktiivisella UI-kielellä, jotta ne vastaavat aina näkyvää kieltä.
 */
export type LuonnosState = {
  /** "Päivitetty"-päivämäärä ISO-muodossa; muotoillaan UI-kielellä. */
  paivitetty: string;
  /**
   * Tutkinnon nimi kaikilla kielillä. Nimet tulevat tutkintorajapinnasta jo
   * `LocalizedString`-muodossa, joten ne välitetään sellaisenaan ja resolvoidaan
   * vasta tässä näkymässä: kortti kääntyy heti UI-kielen mukana eikä loaderia
   * tarvitse revalidoida kielen vaihtuessa.
   */
  tutkinto?: LocalizedString | null;
  /**
   * Valitun osaamisalan nimi, jos tutkinnolla on osaamisaloja ja
   * jokin niistä on valittu. Puuttuu, jos osaamisalaa ei ole valittu tai
   * tutkinnolla ei ole osaamisaloja.
   */
  osaamisala?: LocalizedString | null;
  /** "Poistuu"-päivämäärä ISO-muodossa: säilytysajan päättyminen. */
  poistuu?: string;
};

/** Aiemman raportin kuvaus. */
export type RaporttiState = {
  /** "Luotu"-päivämäärä ISO-muodossa; muotoillaan UI-kielellä. */
  luotu: string;
  /** Tutkinnon nimi kaikilla kielillä (ks. {@link LuonnosState.tutkinto}). */
  tutkinto?: LocalizedString | null;
  /**
   * Valitun osaamisalan nimi, jos raportti on kohdennettu johonkin osaamisalaan.
   * Puuttuu muutoin.
   */
  osaamisala?: LocalizedString | null;
  /**
   * Raportin alkuperäinen kieli: ensisijainen fallback, kun
   * tallennetusta raportista puuttuu nimi nykyisellä UI-kielellä.
   */
  alkuperainenKieli?: Kieli;
  /** "Poistuu"-päivämäärä ISO-muodossa: säilytysajan päättyminen. */
  poistuu?: string;
};

/**
 * Muotoilee ISO-päivämäärän annetulla UI-kielellä (esim. "fi" → "2.6.2026",
 * "sv" → "2 juni 2026", "en" → "Jun 2, 2026"). Muotoilu tehdään asiakaspuolella
 * `i18n.language`:n perusteella, jolloin päivämäärä päivittyy heti kielen
 * vaihtuessa eikä jää loaderin SSR-hetken kielen mukaiseksi.
 */
function muotoilePvm(iso: string | undefined, locale: string): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * Kuten {@link muotoilePvm}, mutta lisää kellonajan (esim. "fi" →
 * "9.6.2026 klo 14.30", "sv" → "9 juni 2026 14:30", "en" → "Jun 9, 2026,
 * 2:30 PM"). Käytetään "Päivitetty"- ja "Luotu"-kentissä, joissa tarkka
 * ajankohta on hyödyllinen; "Poistuu"-säilytyspäivä pidetään pelkkänä
 * päivämääränä.
 */
function muotoilePvmKlo(iso: string | undefined, locale: string): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export type OmatTiedotViewProps = {
  /** Klik "Aloita uusi kysely" → siirrytään AloitaKysely-näkymään. */
  onAloita: () => void;
  /** Mahdollinen tallennettu luonnos. UI-only: oletuksena tyhjä. */
  luonnos?: LuonnosState | null;
  /** Mahdollinen aiempi raportti. UI-only: oletuksena tyhjä. */
  raportti?: RaporttiState | null;
  /** Jatka luonnoksesta. */
  onJatkaLuonnoksesta?: () => void;
  /** Avaa aiempi raportti uudessa välilehdessä. */
  onAvaaRaportti?: () => void;
  /**
   * True, jos luonnoksen/raportin haku epäonnistui (esim. ProcessingApp
   * alhaalla). Tällöin näytetään virhe + "Yritä uudelleen" sen sijaan, että
   * ehdotettaisiin uuden kyselyn aloitusta (joka ei sekään onnistuisi).
   */
  loadError?: boolean;
  /** "Yritä uudelleen": lataa alkutila uudelleen (loaderin revalidointi). */
  onRetry?: () => void;
};

export default function OmatTiedotView({
  onAloita,
  luonnos = null,
  raportti = null,
  onJatkaLuonnoksesta,
  onAvaaRaportti,
  loadError = false,
  onRetry,
}: OmatTiedotViewProps) {
  const { t } = useTranslation();
  const [openKorvaaLuonnos, setOpenKorvaaLuonnos] = useState(false);
  const [openKorvaaRaportti, setOpenKorvaaRaportti] = useState(false);

  const handleAloita = () => {
    // Kun on luonnos tai aiempi raportti, vahvistetaan korvaaminen.
    if (luonnos) {
      setOpenKorvaaLuonnos(true);
      return;
    }
    if (raportti) {
      setOpenKorvaaRaportti(true);
      return;
    }
    onAloita();
  };

  return (
    <Container maxWidth="md" sx={{ py: { handheld: 2, desktop: 4 } }}>
      <Stack spacing={5}>
        <Typography variant="subPageTitle" component="h1">
          {t("omatTiedot.title")}
        </Typography>

        {luonnos && (
          <OmatTiedotLuonnosCard
            luonnos={luonnos}
            onJatka={() => onJatkaLuonnoksesta?.()}
            onAloitaUusi={() => setOpenKorvaaLuonnos(true)}
          />
        )}

        {raportti && (
          <OmatTiedotRaporttiCard
            raportti={raportti}
            onAvaa={() => onAvaaRaportti?.()}
            onAloitaUusi={() => setOpenKorvaaRaportti(true)}
          />
        )}

        {loadError && <ErrorState message={t("omatTiedot.loadError")} onRetry={onRetry} />}

        {!loadError && !luonnos && !raportti && (
          <Box sx={{ display: "flex", justifyContent: "flex-start" }}>
            <Button variant="contained" size="large" startIcon={<AddIcon />} onClick={handleAloita}>
              {t("omatTiedot.startNew")}
            </Button>
          </Box>
        )}

        {!loadError && (luonnos || raportti) && (
          <Box sx={{ display: "flex", justifyContent: "flex-start" }}>
            <Button variant="outlined" size="large" startIcon={<AddIcon />} onClick={handleAloita}>
              {t("omatTiedot.startNew")}
            </Button>
          </Box>
        )}
      </Stack>

      <ConfirmationDialog
        open={openKorvaaLuonnos}
        onClose={() => setOpenKorvaaLuonnos(false)}
        onConfirm={() => {
          setOpenKorvaaLuonnos(false);
          onAloita();
        }}
        title={t("dialogs.korvaaLuonnos.title")}
        bodyLines={[t("dialogs.korvaaLuonnos.text")]}
        cancelLabel={t("dialogs.common.cancel")}
        confirmLabel={t("dialogs.korvaaLuonnos.confirm")}
      />

      <ConfirmationDialog
        open={openKorvaaRaportti}
        onClose={() => setOpenKorvaaRaportti(false)}
        onConfirm={() => {
          setOpenKorvaaRaportti(false);
          onAloita();
        }}
        title={t("dialogs.korvaaRaportti.title")}
        bodyLines={[t("dialogs.korvaaRaportti.text")]}
        cancelLabel={t("dialogs.common.cancel")}
        confirmLabel={t("dialogs.korvaaRaportti.confirm")}
      />
    </Container>
  );
}

function OmatTiedotLuonnosCard({
  luonnos,
  onJatka,
  onAloitaUusi: _onAloitaUusi,
}: {
  luonnos: LuonnosState;
  onJatka: () => void;
  onAloitaUusi: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language || "fi").slice(0, 2);
  const uiKieli = locale as Kieli;
  const osaamisalaNimi = resolveLocalizedString(luonnos.osaamisala, uiKieli, "fi");
  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardContent>
        <Stack spacing={1}>
          <Typography variant="h5" sx={{ color: "text.secondary" }}>
            {t("omatTiedot.cards.luonnos.heading")}
          </Typography>
          <Typography variant="h3" component="h2">
            {resolveLocalizedString(luonnos.tutkinto, uiKieli, "fi")}
          </Typography>
          {osaamisalaNimi && (
            <Typography variant="body" sx={{ color: "text.secondary" }}>
              {t("omatTiedot.cards.osaamisala", { name: osaamisalaNimi })}
            </Typography>
          )}
          <Typography variant="body" sx={{ color: "text.secondary" }}>
            {t("omatTiedot.cards.luonnos.updatedAt", {
              date: muotoilePvmKlo(luonnos.paivitetty, locale),
            })}
          </Typography>
          {luonnos.poistuu && (
            <Typography variant="body" sx={{ color: "text.secondary" }}>
              {t("omatTiedot.cards.luonnos.expiresAt", {
                date: muotoilePvm(luonnos.poistuu, locale),
              })}
            </Typography>
          )}
        </Stack>
      </CardContent>
      <CardActions sx={{ px: 2, pb: 2 }}>
        <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={onJatka}>
          {t("omatTiedot.cards.luonnos.continue")}
        </Button>
      </CardActions>
    </Card>
  );
}

function OmatTiedotRaporttiCard({
  raportti,
  onAvaa,
  onAloitaUusi: _onAloitaUusi,
}: {
  raportti: RaporttiState;
  onAvaa: () => void;
  onAloitaUusi: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language || "fi").slice(0, 2);
  const uiKieli = locale as Kieli;
  // Tallennetusta raportista voi puuttua nimi UI-kielellä, jolloin
  // varakielenä on raportin alkuperäinen kieli.
  const varakieli = raportti.alkuperainenKieli ?? "fi";
  const osaamisalaNimi = resolveLocalizedString(raportti.osaamisala, uiKieli, varakieli);
  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardContent>
        <Stack spacing={1}>
          <Typography variant="h5" sx={{ color: "text.secondary" }}>
            {t("omatTiedot.cards.raportti.heading")}
          </Typography>
          <Typography variant="h3" component="h2">
            {resolveLocalizedString(raportti.tutkinto, uiKieli, varakieli)}
          </Typography>
          {osaamisalaNimi && (
            <Typography variant="body" sx={{ color: "text.secondary" }}>
              {t("omatTiedot.cards.osaamisala", { name: osaamisalaNimi })}
            </Typography>
          )}
          <Typography variant="body" sx={{ color: "text.secondary" }}>
            {t("omatTiedot.cards.raportti.createdAt", {
              date: muotoilePvmKlo(raportti.luotu, locale),
            })}
          </Typography>
          {raportti.poistuu && (
            <Typography variant="body" sx={{ color: "text.secondary" }}>
              {t("omatTiedot.cards.raportti.expiresAt", {
                date: muotoilePvm(raportti.poistuu, locale),
              })}
            </Typography>
          )}
        </Stack>
      </CardContent>
      <CardActions sx={{ px: 2, pb: 2 }}>
        <Button variant="contained" endIcon={<OpenInNewIcon />} onClick={onAvaa}>
          {t("omatTiedot.cards.raportti.open")}
        </Button>
      </CardActions>
    </Card>
  );
}

export { OmatTiedotLuonnosCard, OmatTiedotRaporttiCard };
