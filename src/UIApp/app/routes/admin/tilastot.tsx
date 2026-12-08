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

import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DownloadIcon from "@mui/icons-material/Download";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  FormControl,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import {
  type HaastatteluTilastoRivi,
  type Kieli,
  resolveLocalizedString,
  type TilastoHakuTyyppi,
  type TilastoTutkintoValinta,
  type TutkintoKayttajamaaraRivi,
  type TutkintoYhteenveto,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute, Link as RouterLink } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAdminPathPrefix } from "~/admin/adminPathPrefix";
import { invokeServerFn } from "~/api/fetchUtils";
import { haeTilastotFn } from "~/api/serverFns/admin";
import { isAdmin } from "~/auth/authUtils";
import ErrorState from "~/components/ErrorState";
import { useSnackbar } from "~/components/feedback/snackbar.context";
import { LocalizedDatePicker } from "~/components/LocalizedDatePicker";
import {
  HaastattelutView,
  KayttajamaaratView,
  profiiliTeksti,
  YhteenvetoView,
} from "~/views/admin/TilastotNakymat";

type InitResult = { ok: true; tutkinnot: TilastoTutkintoValinta[] } | { ok: false; tutkinnot: [] };

type TilastoData =
  | TutkintoKayttajamaaraRivi[]
  | TutkintoYhteenveto
  | TutkintoYhteenveto[]
  | HaastatteluTilastoRivi[];

function forbidden(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** SSR-loader: hakee tutkinnon valintalistan. `Admin`-portti. */
const getTilastotInitFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<InitResult> => {
    const request = getRequest();
    if (!isAdmin(request)) throw forbidden();
    try {
      const { readTilastotTutkinnot } = await import("../../../server/statisticsAdmin.server");
      return { ok: true, tutkinnot: await readTilastotTutkinnot() };
    } catch (e) {
      logger.warn(
        `Tilastot (admin): tutkinnon valintalistan haku epäonnistui: ${(e as Error)?.message ?? e}`,
      );
      return { ok: false, tutkinnot: [] };
    }
  },
);

export const Route = createFileRoute("/hallinta/tilastot")({
  loader: () => getTilastotInitFn(),
  component: AdminTilastotPage,
});

const HAKU_TYYPIT: TilastoHakuTyyppi[] = [
  "kayttajamaarat",
  "yhteenveto",
  "yhteenvedot",
  "haastattelut",
];

/** Tilastojen aikavälin alaraja (järjestelmästä ei ole dataa tätä ennen). */
const AIKAVALI_ALARAJA = "2026-01-01";

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Kelpaako ISO-päivämäärä tilastohakuun: oikea muoto ja sallitulla välillä
 * [alaraja, tänään]. Tyhjä merkkijono on sallittu (= ei rajausta).
 */
function pvmKelpaa(s: string): boolean {
  if (!s) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return s >= AIKAVALI_ALARAJA && s <= isoToday();
}

function isoYearAgo(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 1);
  return d.toISOString().slice(0, 10);
}

/** Oletusalkupäivä: viimeiset 12 kk, mutta ei ennen tilastodatan alarajaa. */
function defaultAlku(): string {
  const yearAgo = isoYearAgo();
  return yearAgo < AIKAVALI_ALARAJA ? AIKAVALI_ALARAJA : yearAgo;
}

function AdminTilastotPage() {
  const { t, i18n } = useTranslation();
  const { show } = useSnackbar();
  const tp = (key: string, values?: Record<string, unknown>) =>
    t(`admin.pages.tilastot.${key}`, values);
  const lang = (i18n.language || "fi").slice(0, 2) as Kieli;

  // Linkki API-avaimet-sivulle (jossa myös rajapinnan käyttöohjeet). Julkinen
  // prefiksi luetaan ajonaikaisesti; `to` koottu template-literaalista, joten
  // ohitetaan TanStackin staattinen reittityypitys löyhällä castilla (kuten sivupalkki).
  const apiAvaimetLinkProps = {
    component: RouterLink,
    to: `/${getAdminPathPrefix()}/api-avaimet`,
    // biome-ignore lint/suspicious/noExplicitAny: dynaaminen `to` (template-literaali) ei sovi TanStackin staattiseen reittityyppiin
  } as any;

  const loaded = Route.useLoaderData() as InitResult;
  const tutkinnot = loaded.tutkinnot;

  const [tyyppi, setTyyppi] = useState<TilastoHakuTyyppi>("kayttajamaarat");
  const [tutkintoId, setTutkintoId] = useState<number | "">("");
  const [profiiliId, setProfiiliId] = useState<number | "">("");
  const [alku, setAlku] = useState(defaultAlku());
  const [loppu, setLoppu] = useState(isoToday());

  // Tulos säilytetään yhdessä hakutyypin kanssa, jotta näkymä ei koskaan renderöi
  // edellisen tyypin dataa väärällä esityksellä (esim. olio taulukkona).
  const [result, setResult] = useState<{ tyyppi: TilastoHakuTyyppi; data: TilastoData } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const tarvitseeTutkinnon = tyyppi === "yhteenveto" || tyyppi === "haastattelut";
  const profiilit = tutkinnot.find((tk) => tk.tutkintoId === tutkintoId)?.profiilit ?? [];
  // Käyttäjämäärät erittelevät profiilit itse, joten rajaus koskee vain tutkintokohtaisia hakuja.
  const valittuProfiili = tarvitseeTutkinnon && profiiliId !== "" ? profiiliId : null;

  // Aikaväli on virheellinen jos jompikumpi pää on sallitun välin ulkopuolella
  // tai alkupäivä on loppupäivän jälkeen.
  const aikavaliVirheellinen =
    !pvmKelpaa(alku) || !pvmKelpaa(loppu) || (!!alku && !!loppu && alku > loppu);

  const runQuery = useCallback(async () => {
    if (tarvitseeTutkinnon && tutkintoId === "") {
      setResult(null);
      setError(false);
      return;
    }
    const aikavaliOk = pvmKelpaa(alku) && pvmKelpaa(loppu) && !(!!alku && !!loppu && alku > loppu);
    if (!aikavaliOk) return;
    setBusy(true);
    setError(false);
    try {
      const body = {
        tyyppi,
        tutkintoId: tutkintoId === "" ? undefined : tutkintoId,
        profiiliId: valittuProfiili ?? undefined,
        aikavali: { alku: alku || undefined, loppu: loppu || undefined },
      };
      const res = await invokeServerFn(haeTilastotFn, { data: JSON.stringify(body) });
      if (res.status === 400) {
        setResult(null);
        setError(true);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as { tyyppi: TilastoHakuTyyppi; data: TilastoData };
      setResult({ tyyppi: payload.tyyppi, data: payload.data });
    } catch {
      setResult(null);
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [tyyppi, tutkintoId, valittuProfiili, alku, loppu, tarvitseeTutkinnon]);

  // Hae automaattisesti kun hakutyyppi, tutkinto tai profiili vaihtuu (aikaväli
  // haetaan erikseen "Päivitä"-painikkeella jotta päivämääräkenttien näpyttely ei
  // laukaise jatkuvia kyselyitä).
  // biome-ignore lint/correctness/useExhaustiveDependencies: aikaväli päivitetään napilla, ei efektillä
  useEffect(() => {
    runQuery();
  }, [tyyppi, tutkintoId, valittuProfiili]);

  const buildExport = () => ({
    tyyppi: result?.tyyppi ?? tyyppi,
    tutkintoId: tutkintoId === "" ? null : tutkintoId,
    profiiliId: valittuProfiili,
    aikavali: { alku: alku || null, loppu: loppu || null },
    haettu: new Date().toISOString(),
    data: result?.data ?? null,
  });

  const jsonString = () => JSON.stringify(buildExport(), null, 2);

  const handleDownload = () => {
    if (result == null) return;
    const idPart =
      (tutkintoId === "" ? "" : `-${tutkintoId}`) + (valittuProfiili ? `-p${valittuProfiili}` : "");
    const blob = new Blob([jsonString()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tilastot-${result.tyyppi}${idPart}-${isoToday()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    if (result == null) return;
    try {
      await navigator.clipboard.writeText(jsonString());
      show(tp("copied"), { severity: "success" });
    } catch {
      show(tp("copyError"), { severity: "error" });
    }
  };

  const hasData = result != null && !busy && !error;

  return (
    <Box>
      <Typography
        variant="mainPageTitle"
        component="h1"
        sx={{ fontSize: { handheld: 28, desktop: 36 } }}
      >
        {tp("title")}
      </Typography>
      <Typography variant="body" component="p" sx={{ mt: 1, color: "text.secondary" }}>
        {tp("description")}
      </Typography>

      <Alert severity="info" sx={{ mt: 2 }}>
        {tp("apiOhje.teksti")}{" "}
        <Link {...apiAvaimetLinkProps} sx={{ fontWeight: 600 }}>
          {tp("apiOhje.linkki")}
        </Link>
      </Alert>

      {!loaded.ok && (
        <Box sx={{ mt: 2 }}>
          <ErrorState message={tp("loadError")} />
        </Box>
      )}

      <Stack spacing={2} sx={{ mt: 3 }}>
        <Box>
          <Typography variant="body2" sx={{ mb: 1, color: "text.secondary" }}>
            {tp("haunTyyppi")}
          </Typography>
          <ToggleButtonGroup
            value={tyyppi}
            exclusive
            onChange={(_e, v) => {
              if (!v) return;
              setResult(null);
              setError(false);
              setTyyppi(v as TilastoHakuTyyppi);
            }}
            size="small"
          >
            {HAKU_TYYPIT.map((ty) => (
              <ToggleButton key={ty} value={ty}>
                {tp(`tyyppi.${ty}`)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>

        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap alignItems="flex-end">
          {tarvitseeTutkinnon && (
            <FormControl size="small" sx={{ minWidth: 280 }}>
              <InputLabel id="tilasto-tutkinto-label">{tp("tutkinto")}</InputLabel>
              <Select
                labelId="tilasto-tutkinto-label"
                label={tp("tutkinto")}
                value={tutkintoId === "" ? "" : String(tutkintoId)}
                onChange={(e) => {
                  setProfiiliId("");
                  setTutkintoId(e.target.value === "" ? "" : Number(e.target.value));
                }}
              >
                <MenuItem value="">
                  <em>{tp("valitseTutkinto")}</em>
                </MenuItem>
                {tutkinnot.map((tk) => (
                  <MenuItem key={tk.tutkintoId} value={String(tk.tutkintoId)}>
                    {`${resolveLocalizedString(tk.nimi, lang) || tp("tunnisteFallback", { id: tk.tutkintoId })}${tk.diaarinumero ? ` · ${tk.diaarinumero}` : ""} (${tk.haastatteluita})`}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}

          {tarvitseeTutkinnon && profiilit.length > 0 && (
            <FormControl size="small" sx={{ minWidth: 240 }}>
              <InputLabel id="tilasto-profiili-label">{tp("profiili")}</InputLabel>
              <Select
                labelId="tilasto-profiili-label"
                label={tp("profiili")}
                value={profiiliId === "" ? "" : String(profiiliId)}
                onChange={(e) => setProfiiliId(e.target.value === "" ? "" : Number(e.target.value))}
              >
                <MenuItem value="">
                  <em>{tp("kaikkiProfiilit")}</em>
                </MenuItem>
                {profiilit.map((p) => (
                  <MenuItem key={p.profiiliId} value={String(p.profiiliId)}>
                    {`${profiiliTeksti(p, lang, tp)} (${p.haastatteluita})`}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}

          <LocalizedDatePicker
            label={tp("aikavali.alku")}
            value={alku}
            onChange={setAlku}
            lang={lang}
            minDate={AIKAVALI_ALARAJA}
            maxDate={loppu || isoToday()}
          />
          <LocalizedDatePicker
            label={tp("aikavali.loppu")}
            value={loppu}
            onChange={setLoppu}
            lang={lang}
            minDate={alku || AIKAVALI_ALARAJA}
            maxDate={isoToday()}
          />
          <Button
            variant="contained"
            onClick={runQuery}
            disabled={busy || aikavaliVirheellinen || (tarvitseeTutkinnon && tutkintoId === "")}
            startIcon={busy ? undefined : <SearchIcon />}
          >
            {busy ? <CircularProgress size={20} /> : tp("hae")}
          </Button>
        </Stack>

        {aikavaliVirheellinen && (
          <Typography variant="body2" color="error">
            {tp("aikavali.virhe", { min: AIKAVALI_ALARAJA, max: isoToday() })}
          </Typography>
        )}

        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
          <Button
            variant="outlined"
            onClick={handleDownload}
            disabled={!hasData}
            startIcon={<DownloadIcon />}
          >
            {tp("lataaJson")}
          </Button>
          <Button
            variant="outlined"
            onClick={handleCopy}
            disabled={!hasData}
            startIcon={<ContentCopyIcon />}
          >
            {tp("kopioiJson")}
          </Button>
        </Stack>
      </Stack>

      <Divider sx={{ my: 3 }} />

      {busy ? (
        <Stack alignItems="center" sx={{ py: 6 }}>
          <CircularProgress />
        </Stack>
      ) : error ? (
        <ErrorState message={tp("loadError")} />
      ) : tarvitseeTutkinnon && tutkintoId === "" ? (
        <Typography sx={{ color: "text.secondary" }}>{tp("valitseTutkintoOhje")}</Typography>
      ) : result == null ? (
        <Typography>{tp("empty")}</Typography>
      ) : result.tyyppi === "kayttajamaarat" ? (
        <KayttajamaaratView data={result.data as TutkintoKayttajamaaraRivi[]} tr={tp} lang={lang} />
      ) : result.tyyppi === "yhteenveto" ? (
        <YhteenvetoView data={result.data as TutkintoYhteenveto} tr={tp} lang={lang} />
      ) : result.tyyppi === "yhteenvedot" ? (
        (result.data as TutkintoYhteenveto[]).length === 0 ? (
          <Alert severity="info">{tp("notFound")}</Alert>
        ) : (
          <Stack spacing={4} divider={<Divider />}>
            {(result.data as TutkintoYhteenveto[]).map((yv) => (
              <YhteenvetoView key={yv.tutkintoId} data={yv} tr={tp} lang={lang} />
            ))}
          </Stack>
        )
      ) : (
        <HaastattelutView
          data={result.data as HaastatteluTilastoRivi[]}
          profiilit={
            tutkinnot.find(
              (tk) => tk.tutkintoId === (result.data as HaastatteluTilastoRivi[])[0]?.tutkintoId,
            )?.profiilit ?? []
          }
          tr={tp}
          lang={lang}
        />
      )}
    </Box>
  );
}
