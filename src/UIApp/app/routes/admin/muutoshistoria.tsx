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

import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import {
  type Kieli,
  KONFIGURAATIO_KOHDEALUEET,
  type KohdeAlue,
  type KonfiguraatioMuutosRivi,
  MUUTOSHISTORIA_DEFAULT_LIMIT,
  type MuutoshistoriaTulos,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { haeMuutoshistoriaFn } from "~/api/serverFns/admin";
import { isAdmin } from "~/auth/authUtils";
import ErrorState from "~/components/ErrorState";
import { LocalizedDatePicker } from "~/components/LocalizedDatePicker";
import { MuutoshistoriaTaulukko } from "~/views/admin/MuutoshistoriaNakymat";

type InitResult =
  | { ok: true; tulos: MuutoshistoriaTulos }
  | { ok: false; tulos: { rivit: []; onLisaa: false } };

const TYHJA: { rivit: []; onLisaa: false } = { rivit: [], onLisaa: false };

/** Muutoshistorian aikavälin alaraja (järjestelmästä ei ole dataa tätä ennen). */
const AIKAVALI_ALARAJA = "2026-01-01";

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Kelpaako ISO-päivämäärä: oikea muoto ja sallitulla välillä. Tyhjä = ei rajausta. */
function pvmKelpaa(s: string): boolean {
  if (!s) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return s >= AIKAVALI_ALARAJA && s <= isoToday();
}

function forbidden(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** SSR-loader: hakee ensimmäisen sivun muutoshistoriaa. `Admin`-portti. */
const getMuutoshistoriaInitFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<InitResult> => {
    const request = getRequest();
    if (!isAdmin(request)) throw forbidden();
    try {
      const { readMuutoshistoria } = await import("../../../server/muutoshistoriaAdmin.server");
      return { ok: true, tulos: await readMuutoshistoria({ limit: MUUTOSHISTORIA_DEFAULT_LIMIT }) };
    } catch (e) {
      logger.warn(`Muutoshistoria (admin): alkulataus epäonnistui: ${(e as Error)?.message ?? e}`);
      return { ok: false, tulos: TYHJA };
    }
  },
);

export const Route = createFileRoute("/hallinta/muutoshistoria")({
  loader: () => getMuutoshistoriaInitFn(),
  component: AdminMuutoshistoriaPage,
});

function AdminMuutoshistoriaPage() {
  const { t, i18n } = useTranslation();
  const tp = (key: string, values?: Record<string, unknown>) =>
    t(`admin.pages.muutoshistoria.${key}`, values);
  const lang = (i18n.language || "fi").slice(0, 2) as Kieli;

  const loaded = Route.useLoaderData() as InitResult;

  const [kohdealue, setKohdealue] = useState<KohdeAlue | "">("");
  const [alku, setAlku] = useState("");
  const [loppu, setLoppu] = useState("");

  const [rivit, setRivit] = useState<KonfiguraatioMuutosRivi[]>(loaded.tulos.rivit);
  const [onLisaa, setOnLisaa] = useState<boolean>(loaded.tulos.onLisaa);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(!loaded.ok);

  const aikavaliVirheellinen =
    !pvmKelpaa(alku) || !pvmKelpaa(loppu) || (!!alku && !!loppu && alku > loppu);

  const kohdealueLabel = (k: string) => tp(`kohdealue.${k}`);

  const runQuery = useCallback(
    async (reset: boolean) => {
      const aikavaliOk =
        pvmKelpaa(alku) && pvmKelpaa(loppu) && !(!!alku && !!loppu && alku > loppu);
      if (!aikavaliOk) return;
      setBusy(true);
      setError(false);
      const offset = reset ? 0 : rivit.length;
      try {
        const body = {
          kohdealue: kohdealue === "" ? undefined : kohdealue,
          alku: alku || undefined,
          loppu: loppu || undefined,
          limit: MUUTOSHISTORIA_DEFAULT_LIMIT,
          offset,
        };
        const res = await invokeServerFn(haeMuutoshistoriaFn, { data: JSON.stringify(body) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as MuutoshistoriaTulos;
        setRivit((prev) => (reset ? payload.rivit : [...prev, ...payload.rivit]));
        setOnLisaa(payload.onLisaa);
      } catch {
        if (reset) setRivit([]);
        setError(true);
      } finally {
        setBusy(false);
      }
    },
    [kohdealue, alku, loppu, rivit.length],
  );

  // Hae automaattisesti kun kohdealue vaihtuu (aikaväli haetaan "Päivitä"-napilla).
  // biome-ignore lint/correctness/useExhaustiveDependencies: aikaväli päivitetään napilla
  useEffect(() => {
    runQuery(true);
  }, [kohdealue]);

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

      <Stack
        direction="row"
        spacing={2}
        flexWrap="wrap"
        useFlexGap
        alignItems="flex-end"
        sx={{ mt: 3 }}
      >
        <FormControl size="small" sx={{ minWidth: 220 }}>
          <InputLabel id="muutos-kohdealue-label">{tp("kohdealueSuodatin")}</InputLabel>
          <Select
            labelId="muutos-kohdealue-label"
            label={tp("kohdealueSuodatin")}
            value={kohdealue}
            onChange={(e) => setKohdealue(e.target.value as KohdeAlue | "")}
          >
            <MenuItem value="">
              <em>{tp("kaikki")}</em>
            </MenuItem>
            {KONFIGURAATIO_KOHDEALUEET.map((k) => (
              <MenuItem key={k} value={k}>
                {tp(`kohdealue.${k}`)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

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
          onClick={() => runQuery(true)}
          disabled={busy || aikavaliVirheellinen}
          startIcon={busy ? undefined : <SearchIcon />}
        >
          {busy ? <CircularProgress size={20} /> : tp("paivita")}
        </Button>
      </Stack>

      {aikavaliVirheellinen && (
        <Typography variant="body2" color="error" sx={{ mt: 1 }}>
          {tp("aikavali.virhe", { min: AIKAVALI_ALARAJA, max: isoToday() })}
        </Typography>
      )}

      <Divider sx={{ my: 3 }} />

      {error ? (
        <ErrorState message={tp("loadError")} />
      ) : rivit.length === 0 && !busy ? (
        <Alert severity="info">{tp("empty")}</Alert>
      ) : (
        <>
          <MuutoshistoriaTaulukko
            rivit={rivit}
            tr={tp}
            lang={i18n.language || "fi"}
            kohdealueLabel={kohdealueLabel}
          />
          <Stack alignItems="center" sx={{ mt: 2 }}>
            {busy ? (
              <CircularProgress size={28} />
            ) : onLisaa ? (
              <Button variant="outlined" onClick={() => runQuery(false)}>
                {tp("lataaLisaa")}
              </Button>
            ) : null}
          </Stack>
        </>
      )}
    </Box>
  );
}
