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

import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import { Box, Chip, Fade, Typography } from "@mui/material";
import type { ReactElement } from "react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * Käynnissä olevalle tallennukselle ei ole omaa tilaa: kirjoitus kestää
 * hetken, ja välähtävä "Tallennetaan…" olisi pelkkää liikettä ilman tietoa.
 * Merkitystä on vasta lopputuloksella.
 */
export type TallennuksenTila = "idle" | "tallennettu" | "virhe";

/** Kuinka kauan "Tallennettu" jää näkyviin ennen häivytystä. */
const TALLENNETTU_NAYTTOAIKA_MS = 2000;

/**
 * Autotallennuksen tilateksti yläpalkissa.
 *
 * Korvaa poistetun "Tallenna"-painikkeen: ilman näkyvää tilaa opiskelijalla ei
 * ole mitään merkkiä siitä, onko työ tallessa. Tila luetaan `aria-live`-alueena,
 * jotta myös ruudunlukijan käyttäjä saa saman tiedon — mutta `polite`, jottei se
 * keskeytä lomakkeen täyttöä.
 */
export default function TallennuksenTilaIndikaattori({
  tila,
  kuittausAvain,
}: {
  tila: TallennuksenTila;
  /**
   * Kasvava luku, joka nostaa kuittauksen uudelleen näkyviin.
   *
   * Peräkkäiset tallennukset päätyvät samaan tilaan (`"tallennettu"`), joten
   * pelkkä tila ei kerro, että kyse on uudesta kuittauksesta — ilman avainta
   * vain ensimmäinen tallennus näkyisi ja loput jäisivät häivytettyinä piiloon.
   */
  kuittausAvain?: number;
}) {
  const { t } = useTranslation();
  const [nakyvissa, setNakyvissa] = useState<boolean>(true);

  // "Tallennettu" on kertaluonteinen kuittaus, joten se häivytetään hetken
  // kuluttua — muuten yläpalkkiin jäisi pysyvä elementti kertomaan asiasta,
  // joka on jo nähty. Virhe jää näkyviin, koska se kertoo menetetystä työstä.
  // biome-ignore lint/correctness/useExhaustiveDependencies: kuittausAvain on uudelleennäytön laukaisija, ei efektin lukema arvo
  useEffect(() => {
    setNakyvissa(true);
    if (tila !== "tallennettu") return;
    const timer = setTimeout(() => setNakyvissa(false), TALLENNETTU_NAYTTOAIKA_MS);
    return () => clearTimeout(timer);
  }, [tila, kuittausAvain]);

  // Onnistumispolku on ohimenevä kuittaus, joten se esitetään yläpalkin omalla
  // värillä pelkkänä tekstinä — korostettu pilleri toistuisi jokaisesta
  // tallennuksesta ja veisi huomiota lomakkeen täyttämiseltä. Virhe on
  // päinvastainen tapaus: se jää näkyviin ja vaatii reagointia, joten se
  // nostetaan MUI:n error-Chipiksi, joka erottuu tummasta yläpalkista.
  const sisalto: ReactElement | null =
    tila === "tallennettu" ? (
      <>
        <CheckCircleOutlineIcon fontSize="small" />
        <Typography variant="caption">{t("autosave.saved")}</Typography>
      </>
    ) : tila === "virhe" ? (
      <Chip size="small" color="error" icon={<ErrorOutlineIcon />} label={t("autosave.failed")} />
    ) : null;

  return (
    // Ennen ensimmäistä tallennusta ei ole mitään kerrottavaa, mutta aria-live
    // -alue pidetään DOM:ssa, jotta myös ensimmäinen tilamuutos ilmoitetaan.
    <Box
      role="status"
      aria-live="polite"
      data-ostu="autosave-status"
      sx={{ display: "flex", alignItems: "center", minWidth: 0, color: "inherit" }}
    >
      {sisalto && (
        // Häivytys ei pura sisältöä DOM:sta (ei `unmountOnExit`), jotta
        // yläpalkin asettelu pysyy paikallaan tekstin kadotessa.
        <Fade in={nakyvissa} timeout={{ enter: 200, exit: 600 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, minWidth: 0 }}>{sisalto}</Box>
        </Fade>
      )}
    </Box>
  );
}
