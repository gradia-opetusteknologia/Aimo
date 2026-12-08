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

import DownloadIcon from "@mui/icons-material/Download";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SearchIcon from "@mui/icons-material/Search";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  List,
  ListItem,
  ListItemText,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import type { Kieli, TietopyyntoKayttaja, TietopyyntoVastaus } from "@ostu/models";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { haeTietopyyntoFn } from "~/api/serverFns/admin";
import { isAdmin } from "~/auth/authUtils";

function forbidden(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** SSR-loader: pelkkä `Admin`-portti; varsinainen haku tehdään napista. */
const getGdprInitFn = createServerFn({ method: "GET" }).handler(async (): Promise<{ ok: true }> => {
  const request = getRequest();
  if (!isAdmin(request)) throw forbidden();
  return { ok: true };
});

export const Route = createFileRoute("/hallinta/gdpr")({
  loader: () => getGdprInitFn(),
  component: AdminGdprPage,
});

function AdminGdprPage() {
  const { t, i18n } = useTranslation();
  const tp = (key: string, values?: Record<string, unknown>) =>
    t(`admin.pages.gdpr.${key}`, values);
  const lang = (i18n.language || "fi").slice(0, 2) as Kieli;

  const [tunniste, setTunniste] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [vastaus, setVastaus] = useState<TietopyyntoVastaus | null>(null);

  const fmtPvm = (iso: string | null | undefined): string => {
    if (!iso) return tp("eiArvoa");
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString(lang);
  };

  async function handleHae() {
    const arvo = tunniste.trim();
    if (!arvo) return;
    setBusy(true);
    setError(false);
    try {
      const res = await invokeServerFn(haeTietopyyntoFn, {
        data: JSON.stringify({ tunniste: arvo }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as { vastaus: TietopyyntoVastaus };
      setVastaus(payload.vastaus);
    } catch {
      setVastaus(null);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  function handleDownload() {
    if (!vastaus) return;
    const blob = new Blob([JSON.stringify(vastaus, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safe = (vastaus.tunniste || "kayttaja").replace(/[^a-zA-Z0-9._-]+/g, "_");
    a.download = `tietopyynto-${safe}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const kayttajat = vastaus?.kayttajat ?? [];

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
      <Alert severity="info" sx={{ mt: 2 }}>
        {tp("scope")}
      </Alert>

      <Stack direction={{ handheld: "column", desktop: "row" }} spacing={1} sx={{ mt: 3, mb: 2 }}>
        <TextField
          fullWidth
          label={tp("tunnisteLabel")}
          helperText={tp("tunnisteApu")}
          value={tunniste}
          onChange={(e) => setTunniste(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleHae();
          }}
          slotProps={{ htmlInput: { maxLength: 256 } }}
        />
        <Box>
          <Button
            variant="contained"
            startIcon={busy ? <CircularProgress size={20} color="inherit" /> : <SearchIcon />}
            onClick={handleHae}
            disabled={busy || tunniste.trim() === ""}
            sx={{ minWidth: 180, whiteSpace: "nowrap", height: "56px" }}
          >
            {tp("hae")}
          </Button>
        </Box>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {tp("loadError")}
        </Alert>
      )}

      {vastaus && !error && (
        <Box>
          <Stack
            direction="row"
            spacing={2}
            alignItems="center"
            justifyContent="space-between"
            sx={{ mb: 2, flexWrap: "wrap" }}
          >
            <Typography variant="body" sx={{ color: "text.secondary" }}>
              {tp("haettuAt", { aika: fmtPvm(vastaus.haettuAt) })}
            </Typography>
            {kayttajat.length > 0 && (
              <Button variant="outlined" startIcon={<DownloadIcon />} onClick={handleDownload}>
                {tp("lataaJson")}
              </Button>
            )}
          </Stack>

          {kayttajat.length === 0 ? (
            <Alert severity="warning">{tp("empty")}</Alert>
          ) : (
            <Box>
              {kayttajat.length > 1 && (
                <Alert severity="info" sx={{ mb: 2 }}>
                  {tp("montaOsumaa", { count: kayttajat.length })}
                </Alert>
              )}
              {kayttajat.map((k) => (
                <KayttajaKortti
                  key={k.kayttaja.aimoUserId}
                  data={k}
                  tp={tp}
                  fmtPvm={fmtPvm}
                  monta={kayttajat.length > 1}
                />
              ))}

              <Divider sx={{ my: 3 }} />
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600, mb: 1 }}>
                {tp("rajoituksetOtsikko")}
              </Typography>
              <List dense disablePadding>
                {vastaus.rajoitukset.map((r) => (
                  <ListItem
                    key={r}
                    sx={{ display: "list-item", listStyleType: "disc", ml: 3, py: 0 }}
                  >
                    <ListItemText primary={r} />
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

type TpFn = (key: string, values?: Record<string, unknown>) => string;

/** Avain/arvo-rivi taulukossa. */
function Rivi({ label, value }: { label: string; value: ReactNode }) {
  return (
    <TableRow>
      <TableCell sx={{ fontWeight: 600, width: "40%", verticalAlign: "top" }}>{label}</TableCell>
      <TableCell sx={{ wordBreak: "break-word" }}>{value}</TableCell>
    </TableRow>
  );
}

function Osio({ otsikko, children }: { otsikko: string; children: ReactNode }) {
  return (
    <Box sx={{ mb: 2 }}>
      <Typography variant="subtitle2" component="h4" sx={{ fontWeight: 600, mb: 0.5 }}>
        {otsikko}
      </Typography>
      {children}
    </Box>
  );
}

function KayttajaKortti({
  data,
  tp,
  fmtPvm,
  monta,
}: {
  data: TietopyyntoKayttaja;
  tp: TpFn;
  fmtPvm: (iso: string | null | undefined) => string;
  monta: boolean;
}) {
  const {
    kayttaja,
    keskenerainenIstunto: istunto,
    muistetutEsitiedot,
    raportti,
    analytiikka,
  } = data;
  const otsikko = kayttaja.entraUpn || kayttaja.entraOid;
  const eiArvoa = tp("eiArvoa");

  const sisalto = (
    <Box>
      <Osio otsikko={tp("kayttaja.otsikko")}>
        <Table size="small">
          <TableBody>
            <Rivi label={tp("kayttaja.aimoUserId")} value={kayttaja.aimoUserId} />
            <Rivi label={tp("kayttaja.entraOid")} value={kayttaja.entraOid} />
            <Rivi label={tp("kayttaja.entraUpn")} value={kayttaja.entraUpn || eiArvoa} />
            <Rivi label={tp("kayttaja.uiKieli")} value={kayttaja.uiKieli || eiArvoa} />
            <Rivi label={tp("kayttaja.kyselyKieli")} value={kayttaja.kyselyKieli || eiArvoa} />
            <Rivi label={tp("kayttaja.createdAt")} value={fmtPvm(kayttaja.createdAt)} />
            <Rivi label={tp("kayttaja.lastSeenAt")} value={fmtPvm(kayttaja.lastSeenAt)} />
          </TableBody>
        </Table>
      </Osio>

      <Osio otsikko={tp("istunto.otsikko")}>
        {istunto ? (
          <Box>
            <Table size="small">
              <TableBody>
                <Rivi label={tp("istunto.vaihe")} value={istunto.vaihe || eiArvoa} />
                <Rivi label={tp("istunto.kieli")} value={istunto.kieli || eiArvoa} />
                <Rivi
                  label={tp("istunto.tutkintoId")}
                  value={istunto.tutkintoId == null ? eiArvoa : istunto.tutkintoId}
                />
                <Rivi label={tp("istunto.osaamisala")} value={istunto.osaamisalaKoodi || eiArvoa} />
                <Rivi
                  label={tp("istunto.tutkintonimike")}
                  value={istunto.tutkintonimikeKoodi || eiArvoa}
                />
                <Rivi label={tp("istunto.paivitetty")} value={fmtPvm(istunto.updatedAt)} />
                <Rivi
                  label={tp("istunto.hylatytViestit")}
                  value={
                    istunto.hylatytViestit == null
                      ? tp("istunto.hylatytEiLuettavissa")
                      : istunto.hylatytViestit.length
                  }
                />
              </TableBody>
            </Table>
            <Typography
              variant="caption"
              sx={{ display: "block", mt: 0.5, color: "text.secondary" }}
            >
              {tp("istunto.sisaltoJson")}
            </Typography>
          </Box>
        ) : (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {tp("istunto.eiOle")}
          </Typography>
        )}
      </Osio>

      <Osio otsikko={tp("muistetutEsitiedot.otsikko")}>
        {muistetutEsitiedot ? (
          <Box>
            <Table size="small">
              <TableBody>
                <Rivi
                  label={tp("muistetutEsitiedot.tutkintoId")}
                  value={
                    muistetutEsitiedot.tutkintoId == null ? eiArvoa : muistetutEsitiedot.tutkintoId
                  }
                />
                <Rivi
                  label={tp("muistetutEsitiedot.skeemaVersio")}
                  value={muistetutEsitiedot.skeemaVersio}
                />
                <Rivi
                  label={tp("muistetutEsitiedot.paivitetty")}
                  value={fmtPvm(muistetutEsitiedot.paivitettyAt)}
                />
              </TableBody>
            </Table>
            <Typography
              variant="caption"
              sx={{ display: "block", mt: 0.5, color: "text.secondary" }}
            >
              {tp("muistetutEsitiedot.sisaltoJson")}
            </Typography>
          </Box>
        ) : (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {tp("muistetutEsitiedot.eiOle")}
          </Typography>
        )}
      </Osio>

      <Osio otsikko={tp("raportti.otsikko")}>
        {raportti ? (
          <Table size="small">
            <TableBody>
              <Rivi label={tp("raportti.id")} value={raportti.id} />
              <Rivi label={tp("raportti.tutkintoId")} value={raportti.kohdeTutkintoId} />
              <Rivi
                label={tp("raportti.osaamisala")}
                value={raportti.kohdeOsaamisalaKoodi || eiArvoa}
              />
              <Rivi
                label={tp("raportti.alkuperainenKieli")}
                value={raportti.alkuperainenKieli || eiArvoa}
              />
              <Rivi label={tp("raportti.valmistunut")} value={fmtPvm(raportti.valmistunutAt)} />
              <Rivi
                label={tp("raportti.pdfKielet")}
                value={
                  raportti.pdfKielet.length > 0
                    ? raportti.pdfKielet.join(", ")
                    : tp("raportti.eiPdf")
                }
              />
            </TableBody>
          </Table>
        ) : (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {tp("raportti.eiOle")}
          </Typography>
        )}
      </Osio>

      <Osio otsikko={tp("analytiikka.otsikko")}>
        {analytiikka ? (
          <Box>
            <Table size="small">
              <TableBody>
                <Rivi label={tp("analytiikka.threadId")} value={analytiikka.threadId} />
                <Rivi
                  label={tp("analytiikka.tunnistustulokset", {
                    count: analytiikka.tunnistustulokset.length,
                  })}
                  value={analytiikka.haastattelu ? "✓" : eiArvoa}
                />
              </TableBody>
            </Table>
            <Typography
              variant="caption"
              sx={{ display: "block", mt: 0.5, color: "text.secondary" }}
            >
              {tp("analytiikka.huomio")}
            </Typography>
          </Box>
        ) : (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {tp("analytiikka.eiOle")}
          </Typography>
        )}
      </Osio>
    </Box>
  );

  if (!monta) {
    return <Box sx={{ mt: 1 }}>{sisalto}</Box>;
  }

  return (
    <Accordion defaultExpanded>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography sx={{ fontWeight: 600 }}>{otsikko}</Typography>
          <Chip size="small" label={kayttaja.aimoUserId.slice(0, 8)} />
        </Stack>
      </AccordionSummary>
      <AccordionDetails>{sisalto}</AccordionDetails>
    </Accordion>
  );
}
