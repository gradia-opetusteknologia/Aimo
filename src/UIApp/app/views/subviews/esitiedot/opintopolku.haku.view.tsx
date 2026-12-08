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

import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Link,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import type {
  KoulutusTyyppi,
  OpintopolkuHaeResponse,
  OpintopolkuVirheResponse,
  OpiskelijaProfiiliInput,
  TuontiVirheluokka,
} from "@ostu/models";
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Trans, useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { opintopolkuHakuFn } from "~/api/serverFns/opintopolku";
import ConfirmationDialog from "~/components/dialogs/confirmation.dialog";
import OpintopolkuStatusCard, {
  type OpintopolkuStatus,
} from "~/components/opintopolku/OpintopolkuStatusCard";
import { useFeatureFlags } from "~/utils/featureFlags";
import { tyhjennaTuonti, yhdistaTuonti } from "~/utils/opintopolkuTuonti";

// Kevyt nappi-gating; auktoritatiivinen validointi tehdään palvelimella
// (urlValidation.ts). Hostit: opintopolku.fi ja testiopintopolku.fi.
const OPINTOPOLKU_URL_RE =
  /^https:\/\/(testi)?opintopolku\.fi\/koski\/(api\/)?opinnot\/[A-Za-z0-9_-]+$/;

/** Ohjetekstin linkki Oma Opintopolku -palveluun; `Trans` antaa linkkitekstin lapsina. */
function OpintopolkuPalveluLinkki({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Link href={t("opintopolku.helpLinkUrl")} target="_blank" rel="noopener noreferrer">
      {children}
      <span style={visuallyHidden}> ({t("common.opensInNewTab")})</span>
    </Link>
  );
}

// Dev-only: valmiit testiprofiilit, jotka vastaavat yksikkötestien synteettisiä
// fikstuureita (`ProcessingApp/test/fixtures/koski/`). Lähetetään palvelimelle
// `fixture:<nimi>`-syötteenä, jonka jakolinkkiClient lataa kehitysmoodissa.
const OPINTOPOLKU_PROFIILI_FIKSTUURIT = [
  { nimi: "oppija-perus", label: "Perus (peruskoulu + ammatillinen)" },
  { nimi: "oppija-monilainen", label: "Monilainen (useita tutkintoja)" },
  { nimi: "oppija-lukio", label: "Lukio + ylioppilastutkinto" },
  { nimi: "oppija-amk", label: "Ammattikorkeakoulu (valmistunut)" },
  { nimi: "oppija-yliopisto", label: "Yliopisto + ylioppilastutkinto (VIRTA)" },
  { nimi: "oppija-keskeytynyt", label: "Ammatillinen, keskeytynyt" },
  { nimi: "oppija-osaamisala", label: "Ammatillinen kesken + osaamisala" },
  { nimi: "oppija-aikuisperus", label: "Aikuisten perusopetus" },
  { nimi: "oppija-oikea-avoinamk", label: "Oikea: Avoin AMK (Jamk, VIRTA)" },
  { nimi: "oppija-oikea-ammatillinen", label: "Oikea: Ammatillinen (Gradia, 2 tutkintoa)" },
  {
    nimi: "oppija-oikea-liiketoiminta",
    label: "Oikea: Ammatillinen + lukio-opintoja + avoin AMK + YO",
  },
  { nimi: "oppija-oikea-lukio", label: "Oikea: Lukion oppimäärä (150 op) + YO" },
] as const;

// Dev-only: virhetilanteiden emulointi (EI valmis profiili eikä fikstuuri).
// Lähetetään palvelimelle `virhe:<luokka>`-syötteenä, jonka jakolinkkiClient
// heittää suoraan kyseisen virheluokan — virhe perustuu luokitukseen, ei
// dataan. Kattaa kaikki TuontiVirheluokka-arvot, jotta koko virheputki
// (status + lokalisoitu UI-viesti) on testattavissa käyttöliittymästä.
const OPINTOPOLKU_VIRHE_FIKSTUURIT = [
  { luokka: "validointi", label: "Validointivirhe (kelpaamaton linkki)" },
  { luokka: "vanhentunut", label: "Vanhentunut tai virheellinen linkki" },
  { luokka: "verkko", label: "Verkkovirhe / aikakatkaisu" },
  { luokka: "http", label: "Palveluvirhe (HTTP 5xx)" },
  { luokka: "ei_json", label: "Vastaus ei ollut JSONia" },
  { luokka: "skeema", label: "Skeemavirhe (odottamaton rakenne)" },
  { luokka: "tuntematon", label: "Tuntematon virhe" },
] as const satisfies ReadonlyArray<{ luokka: TuontiVirheluokka; label: string }>;

export type OpintopolkuHakuViewProps = {
  /**
   * Kutsutaan kerran, jotta yhteinen NavigationButtons-paneeli (Seuraava-painike)
   * sallii eteenpäin siirtymisen aina (linkki on valinnainen).
   */
  onValidityChange?: (valid: boolean) => void;
  opiskelijaProfiili: OpiskelijaProfiiliInput;
  setOpiskelijaProfiili: Dispatch<SetStateAction<OpiskelijaProfiiliInput>>;
  /** AHOT-kohdetutkinto, jota vasten Koski-data täsmätään. */
  valittuTutkintoId: number | null;
  valittuOsaamisalaKoodi: string | null;
  setValittuOsaamisalaKoodi: (koodi: string | null) => void;
  /** Päivittää Opinnot-näkymän dynaamiset jatko-opintonäkymät. */
  setSelectedJatkoOpinnot: (opts: KoulutusTyyppi[]) => void;
};

export default function OpintopolkuHakuView({
  onValidityChange,
  opiskelijaProfiili,
  setOpiskelijaProfiili,
  valittuTutkintoId,
  valittuOsaamisalaKoodi,
  setValittuOsaamisalaKoodi,
  setSelectedJatkoOpinnot,
}: OpintopolkuHakuViewProps) {
  const { t, i18n } = useTranslation();
  const { showOpintopolkuFixtures } = useFeatureFlags();
  const [linkki, setLinkki] = useState<string>("");
  const [valittuFixture, setValittuFixture] = useState<string | null>(null);
  const [showError, setShowError] = useState<boolean>(false);
  const [status, setStatus] = useState<OpintopolkuStatus>({ kind: "idle" });
  const [openClearConfirm, setOpenClearConfirm] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    onValidityChange?.(true);
  }, [onValidityChange]);

  /** Aiemman Opintopolku-tuonnin päivä, kun profiili on esitäytetty. */
  const aiemmanHaunPaiva = useMemo(() => {
    const iso = opiskelijaProfiili.opintopolkuHaettuAt;
    if (!iso || status.kind !== "idle") return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(i18n.language || "fi");
  }, [opiskelijaProfiili.opintopolkuHaettuAt, status.kind, i18n.language]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const isLinkkiValid = useMemo(() => {
    if (!linkki.trim()) return false;
    return OPINTOPOLKU_URL_RE.test(linkki.trim());
  }, [linkki]);

  const virheViesti = (virheluokka: TuontiVirheluokka): string => {
    switch (virheluokka) {
      case "vanhentunut":
        return t("opintopolku.status.error.vanhentunut");
      case "validointi":
        return t("opintopolku.status.error.validointi");
      case "verkko":
      case "http":
        return t("opintopolku.status.error.verkko");
      case "ei_json":
      case "skeema":
        return t("opintopolku.status.error.skeema");
      default:
        return t("opintopolku.status.error.tuntematon");
    }
  };

  /** Yhdistää tuodun profiilin tilaan ja päivittää johdetut valinnat. */
  const applyImport = (resp: OpintopolkuHaeResponse) => {
    const imported = resp.profiili;
    setOpiskelijaProfiili((prev) => yhdistaTuonti(prev, imported));

    const koulutukset = imported.opinnot?.koulutukset ?? [];
    const tyypit = Array.from(
      new Set(koulutukset.map((k) => k.tyyppi).filter((tp): tp is KoulutusTyyppi => tp !== "muu")),
    );
    setSelectedJatkoOpinnot(tyypit);

    let osaamisalaKoodi: string | undefined;
    for (const k of koulutukset) {
      if (k.tyyppi === "ammatillinenKoulutus" && k.osaamisala?.koodiarvo) {
        osaamisalaKoodi = k.osaamisala.koodiarvo;
        break;
      }
    }
    if (osaamisalaKoodi && !valittuOsaamisalaKoodi) {
      setValittuOsaamisalaKoodi(osaamisalaKoodi);
    }
  };

  /** Lähettää BFF-pyynnön annetulla jakolinkkisyötteellä ja päivittää tilan. */
  const suoritaHaku = async (jakolinkkiUrl: string) => {
    setShowError(false);
    setStatus({ kind: "loading" });
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await invokeServerFn(opintopolkuHakuFn, {
        data: JSON.stringify({
          jakolinkkiUrl,
          tutkinto_id: valittuTutkintoId != null ? String(valittuTutkintoId) : undefined,
          osaamisala_koodi: valittuOsaamisalaKoodi ?? undefined,
        }),
        signal: controller.signal,
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !data) {
        const virheluokka = ((data as OpintopolkuVirheResponse | null)?.virheluokka ??
          "tuntematon") as TuontiVirheluokka;
        setStatus({ kind: "error", viesti: virheViesti(virheluokka) });
        return;
      }
      const resp = data as OpintopolkuHaeResponse;
      applyImport(resp);
      setStatus({
        kind: "success",
        rivit: resp.status.tunnistetutRivit,
        ohitetut: resp.status.ohitetutRivit,
      });
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        setStatus({ kind: "idle" });
        return;
      }
      setStatus({ kind: "error", viesti: virheViesti("verkko") });
    } finally {
      abortRef.current = null;
    }
  };

  const handleFetch = () => {
    if (!isLinkkiValid) {
      setShowError(true);
      return;
    }
    // Oikealla linkillä haettaessa nollataan mahdollinen dev-testivalinta,
    // jottei fikstuuri-/virhenapin korostus jää harhaanjohtavasti päälle.
    setValittuFixture(null);
    void suoritaHaku(linkki.trim());
  };

  const handleCancelLoading = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus({ kind: "idle" });
  };

  const handleClearConfirmed = () => {
    setLinkki("");
    setValittuFixture(null);
    setShowError(false);
    setStatus({ kind: "idle" });
    setOpenClearConfirm(false);
    setOpiskelijaProfiili(tyhjennaTuonti);
    setSelectedJatkoOpinnot([]);
  };

  return (
    <Container maxWidth="md" sx={{ py: { handheld: 2, desktop: 4 } }}>
      <Stack spacing={4}>
        <Typography variant="subPageTitle" component="h1">
          {t("opintopolku.heading")}
        </Typography>

        <Typography variant="body">
          <Trans
            t={t}
            i18nKey="opintopolku.intro"
            components={{ palvelu: <OpintopolkuPalveluLinkki /> }}
          />
        </Typography>

        {/* Esitäytetyssä kyselyssä opintotiedot voivat olla kuukausia vanhoja.
            Aimo ei hae niitä automaattisesti uudelleen, joten kerrotaan
            hakupäivä — tältä sivulta tiedot voi halutessaan hakea tuoreina. */}
        {aiemmanHaunPaiva && (
          <Alert severity="info">
            {t("opintopolku.aiemminHaettu", { paiva: aiemmanHaunPaiva })}
          </Alert>
        )}

        <TextField
          label={t("opintopolku.linkLabel")}
          placeholder={t("opintopolku.linkPlaceholder")}
          value={linkki}
          onChange={(e) => {
            setLinkki(e.target.value);
            if (showError) setShowError(false);
          }}
          fullWidth
          error={showError && !isLinkkiValid}
          helperText={
            showError && !isLinkkiValid ? t("opintopolku.linkValidationError") : undefined
          }
          inputProps={{ inputMode: "url", autoComplete: "off" }}
        />

        <Box sx={{ display: "flex", justifyContent: "flex-start", gap: 2, flexWrap: "wrap" }}>
          <Button
            variant="contained"
            size="large"
            startIcon={<ArrowDownwardIcon />}
            disabled={!isLinkkiValid || status.kind === "loading"}
            onClick={handleFetch}
          >
            {t("opintopolku.fetch")}
          </Button>
          {status.kind === "success" && (
            <Button
              variant="text"
              size="large"
              startIcon={<DeleteOutlineIcon />}
              onClick={() => setOpenClearConfirm(true)}
            >
              {t("opintopolku.clear")}
            </Button>
          )}
        </Box>

        {showOpintopolkuFixtures && (
          <Card variant="outlined" sx={{ borderStyle: "dashed", borderColor: "error.main" }}>
            <CardContent>
              <Typography variant="h4" display="block">
                Testaa valmiilla profiililla
              </Typography>
              <Typography variant="body" display="block" sx={{ mt: 0.5, mb: 2 }}>
                Lataa valmis Opintopolku-profiili (samat synteettiset fikstuurit kuin
                yksikkötesteissä). Vaihtoehto jakolinkin liittämiselle.
              </Typography>
              <Stack
                direction={{ handheld: "column", desktop: "row" }}
                spacing={1}
                useFlexGap
                flexWrap="wrap"
              >
                {OPINTOPOLKU_PROFIILI_FIKSTUURIT.map((f) => (
                  <Button
                    key={f.nimi}
                    variant={valittuFixture === f.nimi ? "contained" : "outlined"}
                    size="small"
                    disabled={status.kind === "loading"}
                    onClick={() => {
                      setValittuFixture(f.nimi);
                      void suoritaHaku(`fixture:${f.nimi}`);
                    }}
                    sx={{
                      textTransform: "none",
                      minWidth: 0,
                      px: 1.5,
                      py: 0.25,
                      fontSize: { handheld: "0.75rem", desktop: "1rem" },
                      borderRadius: 12,
                    }}
                    aria-label={`Lataa profiili: ${f.label}`}
                  >
                    {f.label}
                  </Button>
                ))}
              </Stack>

              <Typography variant="h4" display="block" sx={{ mt: 3 }}>
                Testaa virhetilanteella
              </Typography>
              <Typography variant="body" display="block" sx={{ mt: 0.5, mb: 2 }}>
                Ei profiili eikä fikstuuri, vaan virhetilanteen emulointi: laukaisee palvelimen
                virheluokituksen ja näyttää käyttäjälle palautuvan virheviestin.
              </Typography>
              <Stack
                direction={{ handheld: "column", desktop: "row" }}
                spacing={1}
                useFlexGap
                flexWrap="wrap"
              >
                {OPINTOPOLKU_VIRHE_FIKSTUURIT.map((f) => {
                  const syote = `virhe:${f.luokka}`;
                  return (
                    <Button
                      key={f.luokka}
                      variant={valittuFixture === syote ? "contained" : "outlined"}
                      color="error"
                      size="small"
                      disabled={status.kind === "loading"}
                      onClick={() => {
                        setValittuFixture(syote);
                        void suoritaHaku(syote);
                      }}
                      sx={{
                        textTransform: "none",
                        minWidth: 0,
                        px: 1.5,
                        py: 0.25,
                        fontSize: { handheld: "0.75rem", desktop: "1rem" },
                        borderRadius: 12,
                      }}
                      aria-label={`Emuloi virhetilanne: ${f.label}`}
                    >
                      {f.label}
                    </Button>
                  );
                })}
              </Stack>
            </CardContent>
          </Card>
        )}

        <OpintopolkuStatusCard
          status={status}
          onCancel={status.kind === "loading" ? handleCancelLoading : undefined}
        />
      </Stack>

      <ConfirmationDialog
        open={openClearConfirm}
        onClose={() => setOpenClearConfirm(false)}
        onConfirm={handleClearConfirmed}
        title={t("opintopolku.clearConfirm.title")}
        bodyLines={[t("opintopolku.clearConfirm.text")]}
        cancelLabel={t("dialogs.common.cancel")}
        confirmLabel={t("opintopolku.clearConfirm.confirm")}
      />
    </Container>
  );
}
