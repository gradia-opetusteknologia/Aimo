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
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  alpha,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import type { ApiAvainLuotu, ApiAvainMeta, Kieli } from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { getApiAvaimetFn, kumoaApiAvainFn, luoApiAvainFn } from "~/api/serverFns/admin";
import { isAdmin } from "~/auth/authUtils";
import { useSnackbar } from "~/components/feedback/snackbar.context";

type InitResult = { ok: true; avaimet: ApiAvainMeta[] } | { ok: false; avaimet: [] };

/** Tyyli koodilohkoille (otsakkeet, esimerkit) ohjeistuksessa. */
const koodiSx = {
  m: 0,
  p: 1.5,
  borderRadius: 1,
  bgcolor: "action.hover",
  fontFamily: "monospace",
  fontSize: 13,
  whiteSpace: "pre-wrap",
  wordBreak: "break-all",
} as const;

/** Julkisen raportointirajapinnan päätepisteet (perusosoitteeseen suhteutettuna). */
const paatepisteet = [
  { metodi: "GET", polku: "/statistiikat/tutkinnot", kuvausAvain: "ohje.paatepiste.tutkinnot" },
  {
    metodi: "GET",
    polku: "/statistiikat/yhteenveto/{tutkintoId}",
    kuvausAvain: "ohje.paatepiste.yhteenveto",
  },
  {
    metodi: "GET",
    polku: "/statistiikat/yhteenvedot",
    kuvausAvain: "ohje.paatepiste.yhteenvedot",
  },
  {
    metodi: "GET",
    polku: "/statistiikat/haastattelut/{tutkintoId}",
    kuvausAvain: "ohje.paatepiste.haastattelut",
  },
  { metodi: "GET", polku: "/openapi.json", kuvausAvain: "ohje.paatepiste.openapi" },
] as const;

/** Power BI -ohjeen vaiheiden i18n-avaimet (`ohje.*`). */
const powerBiVaiheet = [
  "powerBiVaihe1",
  "powerBiVaihe2",
  "powerBiVaihe3",
  "powerBiVaihe4",
] as const;

function forbidden(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** SSR-loader: hakee avainlistan. `Admin`-portti. */
const getApiAvaimetInitFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<InitResult> => {
    const request = getRequest();
    if (!isAdmin(request)) throw forbidden();
    try {
      const { readApiAvaimet } = await import("../../../server/apiAvaimetAdmin.server");
      const { entraHeaders } = await import("~/auth/serverAuth");
      return { ok: true, avaimet: await readApiAvaimet(entraHeaders(request)) };
    } catch (e) {
      logger.warn(`API-avaimet (admin): listan haku epäonnistui: ${(e as Error)?.message ?? e}`);
      return { ok: false, avaimet: [] };
    }
  },
);

export const Route = createFileRoute("/hallinta/api-avaimet")({
  loader: () => getApiAvaimetInitFn(),
  component: AdminApiAvaimetPage,
});

function AdminApiAvaimetPage() {
  const { t, i18n } = useTranslation();
  const { show } = useSnackbar();
  const tp = (key: string, values?: Record<string, unknown>) =>
    t(`admin.pages.apiAvaimet.${key}`, values);
  const lang = (i18n.language || "fi").slice(0, 2) as Kieli;

  const loaded = Route.useLoaderData() as InitResult;
  const [avaimet, setAvaimet] = useState<ApiAvainMeta[]>(loaded.avaimet);
  const [latausVirhe, setLatausVirhe] = useState(!loaded.ok);
  const [busy, setBusy] = useState(false);

  // Luonti-dialogi
  const [luoAuki, setLuoAuki] = useState(false);
  const [kuvaus, setKuvaus] = useState("");
  const [luonti, setLuonti] = useState(false);

  // "Avain luotu" -dialogi (näytetään kerran)
  const [luotuAvain, setLuotuAvain] = useState<ApiAvainLuotu | null>(null);

  // Kumoamisvahvistus
  const [kumottava, setKumottava] = useState<ApiAvainMeta | null>(null);
  const [kumoaminen, setKumoaminen] = useState(false);

  // Rajapinnan perusosoite ohjeistusta varten (vain selaimessa, vältetään hydraatiopoikkeama).
  const [perusosoite, setPerusosoite] = useState("https://<palvelin>/api/raportointi");
  useEffect(() => {
    setPerusosoite(`${window.location.origin}/api/raportointi`);
  }, []);

  function fmtPvm(iso: string | null): string {
    if (!iso) return tp("eiKaytetty");
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "–" : d.toLocaleString(lang);
  }

  async function refresh() {
    setBusy(true);
    try {
      const res = await invokeServerFn(getApiAvaimetFn);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as { avaimet: ApiAvainMeta[] };
      setAvaimet(payload.avaimet);
      setLatausVirhe(false);
    } catch {
      setLatausVirhe(true);
    } finally {
      setBusy(false);
    }
  }

  async function handleLuo() {
    setLuonti(true);
    try {
      const res = await invokeServerFn(luoApiAvainFn, {
        data: JSON.stringify({ kuvaus: kuvaus.trim() || null }),
      });
      if (res.status !== 201) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as { luotu: ApiAvainLuotu };
      setLuoAuki(false);
      setKuvaus("");
      setLuotuAvain(payload.luotu);
      show(tp("toast.luotu"), { severity: "success" });
      await refresh();
    } catch {
      show(tp("toast.luontiVirhe"), { severity: "error" });
    } finally {
      setLuonti(false);
    }
  }

  async function handleKumoa() {
    if (!kumottava) return;
    setKumoaminen(true);
    try {
      const res = await invokeServerFn(kumoaApiAvainFn, {
        data: JSON.stringify({ id: kumottava.id }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setKumottava(null);
      show(tp("toast.kumottu"), { severity: "success" });
      await refresh();
    } catch {
      show(tp("toast.kumoamisVirhe"), { severity: "error" });
    } finally {
      setKumoaminen(false);
    }
  }

  async function kopioiAvain() {
    if (!luotuAvain) return;
    try {
      await navigator.clipboard.writeText(luotuAvain.avain);
      show(tp("toast.kopioitu"), { severity: "success" });
    } catch {
      show(tp("toast.kopiointiVirhe"), { severity: "error" });
    }
  }

  return (
    <Box>
      <Typography
        variant="mainPageTitle"
        component="h1"
        sx={{ fontSize: { handheld: 28, desktop: 36 } }}
      >
        {tp("title")}
      </Typography>
      <Typography variant="body" component="p" sx={{ mt: 2, color: "text.secondary" }}>
        {tp("description")}
      </Typography>

      <Stack direction="row" spacing={1} sx={{ mt: 3, mb: 2 }}>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setLuoAuki(true)}>
          {tp("luoUusi")}
        </Button>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={refresh} disabled={busy}>
          {tp("paivita")}
        </Button>
        {busy && <CircularProgress size={24} sx={{ alignSelf: "center" }} />}
      </Stack>

      {latausVirhe && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {tp("latausVirhe")}
        </Alert>
      )}

      {avaimet.length === 0 ? (
        <Alert severity="info">{tp("tyhja")}</Alert>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{tp("sarake.tunniste")}</TableCell>
              <TableCell>{tp("sarake.kuvaus")}</TableCell>
              <TableCell>{tp("sarake.luotu")}</TableCell>
              <TableCell>{tp("sarake.viimeisinKaytto")}</TableCell>
              <TableCell>{tp("sarake.tila")}</TableCell>
              <TableCell align="right">{tp("sarake.toiminnot")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {avaimet.map((avain) => (
              <TableRow key={avain.id}>
                <TableCell sx={{ fontFamily: "monospace" }}>{avain.etuliite}…</TableCell>
                <TableCell>{avain.kuvaus || "–"}</TableCell>
                <TableCell>{fmtPvm(avain.luotuAt)}</TableCell>
                <TableCell>{fmtPvm(avain.viimeisinKayttoAt)}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    color={avain.voimassa ? "success" : "default"}
                    label={avain.voimassa ? tp("tila.voimassa") : tp("tila.kumottu")}
                  />
                </TableCell>
                <TableCell align="right">
                  {avain.voimassa && (
                    <Tooltip title={tp("kumoa")}>
                      <IconButton
                        size="small"
                        color="error"
                        aria-label={tp("kumoa")}
                        onClick={() => setKumottava(avain)}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* Rajapinnan käyttöohje */}
      <Accordion sx={{ mt: 4 }} defaultExpanded={avaimet.length === 0}>
        <AccordionSummary
          expandIcon={<ExpandMoreIcon />}
          sx={{
            bgcolor: (theme) => alpha(theme.palette.info.main, 0.12),
            "& .MuiAccordionSummary-content": { alignItems: "center", gap: 1 },
          }}
        >
          <InfoOutlinedIcon fontSize="small" color="info" />
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
            {tp("ohje.otsikko")}
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={2.5}>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {tp("ohje.johdanto")}
            </Typography>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {tp("ohje.todennusOtsikko")}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
                {tp("ohje.todennusTeksti")}
              </Typography>
              <Box component="pre" sx={koodiSx}>
                {"Authorization: Bearer <avain>\nX-API-Key: <avain>"}
              </Box>
              <Typography variant="body2" sx={{ color: "text.secondary", mt: 1 }}>
                {tp("ohje.todennusHuomio")}
              </Typography>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {tp("ohje.perusosoiteOtsikko")}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
                {tp("ohje.perusosoiteTeksti")}
              </Typography>
              <Box component="pre" sx={koodiSx}>
                {perusosoite}
              </Box>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {tp("ohje.paatepisteetOtsikko")}
              </Typography>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{tp("ohje.sarake.metodi")}</TableCell>
                    <TableCell>{tp("ohje.sarake.polku")}</TableCell>
                    <TableCell>{tp("ohje.sarake.kuvaus")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paatepisteet.map((p) => (
                    <TableRow key={p.polku}>
                      <TableCell sx={{ fontFamily: "monospace" }}>{p.metodi}</TableCell>
                      <TableCell sx={{ fontFamily: "monospace", wordBreak: "break-all" }}>
                        {p.polku}
                      </TableCell>
                      <TableCell>{tp(p.kuvausAvain)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {tp("ohje.parametritOtsikko")}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                {tp("ohje.parametritTeksti")}
              </Typography>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {tp("ohje.profiiliOtsikko")}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                {tp("ohje.profiiliTeksti")}
              </Typography>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {tp("ohje.esimerkkiOtsikko")}
              </Typography>
              <Stack spacing={1}>
                <Box component="pre" sx={koodiSx}>
                  {`curl -H "Authorization: Bearer <avain>" \\\n  "${perusosoite}/statistiikat/tutkinnot"`}
                </Box>
                <Box component="pre" sx={koodiSx}>
                  {`Invoke-RestMethod -Uri "${perusosoite}/statistiikat/tutkinnot" \`\n  -Headers @{ "X-API-Key" = "<avain>" }`}
                </Box>
                <Box component="pre" sx={koodiSx}>
                  {`(Invoke-WebRequest -Uri "${perusosoite}/statistiikat/tutkinnot" \`\n  -Headers @{ "X-API-Key" = "<avain>" }).Content`}
                </Box>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {tp("ohje.esimerkkiPowershellHuomio")}
                </Typography>
              </Stack>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {tp("ohje.powerBiOtsikko")}
              </Typography>
              <Box component="ol" sx={{ m: 0, pl: 3 }}>
                {powerBiVaiheet.map((avain) => (
                  <Typography
                    key={avain}
                    component="li"
                    variant="body2"
                    sx={{ color: "text.secondary" }}
                  >
                    {tp(`ohje.${avain}`)}
                  </Typography>
                ))}
              </Box>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {tp("ohje.virheetOtsikko")}
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 3 }}>
                <Typography component="li" variant="body2" sx={{ color: "text.secondary" }}>
                  {tp("ohje.virhe401")}
                </Typography>
                <Typography component="li" variant="body2" sx={{ color: "text.secondary" }}>
                  {tp("ohje.virhe400")}
                </Typography>
                <Typography component="li" variant="body2" sx={{ color: "text.secondary" }}>
                  {tp("ohje.virhe500")}
                </Typography>
              </Box>
            </Box>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* Luonti-dialogi */}
      <Dialog open={luoAuki} onClose={() => !luonti && setLuoAuki(false)} fullWidth maxWidth="sm">
        <DialogTitle>{tp("luoDialog.otsikko")}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label={tp("luoDialog.kuvausLabel")}
            helperText={tp("luoDialog.kuvausApu")}
            value={kuvaus}
            onChange={(e) => setKuvaus(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 200 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLuoAuki(false)} disabled={luonti}>
            {tp("luoDialog.peruuta")}
          </Button>
          <Button variant="contained" onClick={handleLuo} disabled={luonti}>
            {luonti ? <CircularProgress size={20} /> : tp("luoDialog.luo")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* "Avain luotu" -dialogi (näytetään kerran) */}
      <Dialog open={luotuAvain != null} onClose={() => setLuotuAvain(null)} fullWidth maxWidth="sm">
        <DialogTitle>{tp("avainDialog.otsikko")}</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            {tp("avainDialog.varoitus")}
          </Alert>
          <TextField
            fullWidth
            label={tp("avainDialog.avainLabel")}
            value={luotuAvain?.avain ?? ""}
            slotProps={{
              input: {
                readOnly: true,
                sx: { fontFamily: "monospace" },
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton aria-label={tp("avainDialog.kopioi")} onClick={kopioiAvain}>
                      <ContentCopyIcon />
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setLuotuAvain(null)}>
            {tp("avainDialog.sulje")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Kumoamisvahvistus */}
      <Dialog open={kumottava != null} onClose={() => !kumoaminen && setKumottava(null)}>
        <DialogTitle>{tp("kumoaDialog.otsikko")}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {tp("kumoaDialog.teksti", { tunniste: `${kumottava?.etuliite ?? ""}…` })}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setKumottava(null)} disabled={kumoaminen}>
            {tp("kumoaDialog.peruuta")}
          </Button>
          <Button color="error" variant="contained" onClick={handleKumoa} disabled={kumoaminen}>
            {kumoaminen ? <CircularProgress size={20} /> : tp("kumoaDialog.vahvista")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
