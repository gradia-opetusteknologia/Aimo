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

import CloseIcon from "@mui/icons-material/Close";
import EditIcon from "@mui/icons-material/Edit";
import RefreshIcon from "@mui/icons-material/Refresh";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import SaveIcon from "@mui/icons-material/Save";
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  DEFAULT_ACCESSIBILITY_STATEMENT,
  type Kieli,
  type Saavutettavuusseloste,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { getStatementAdminFn, saveStatementAdminFn } from "~/api/serverFns/admin";
import { isAdmin } from "~/auth/authUtils";
import ErrorState from "~/components/ErrorState";
import { useSnackbar } from "~/components/feedback/snackbar.context";

const LANGS = ["fi", "sv", "en"] as const;

/** Tallennetun selosteen muoto: kaikki kolme kieltä aina läsnä (tyhjä = ""). */
type StatementForm = Saavutettavuusseloste;

/** Latauksen tulos: onnistuessa seloste, epäonnistuessa virhe (ProcessingApp alhaalla). */
type LoadResult = { ok: true; statement: StatementForm } | { ok: false };

/** 403-vastaus loaderista (puolustus syvyydessä; layout estää jo ei-adminit). */
function forbidden(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * Reitin SSR-loader: lukee selosteen suoraan ProcessingAppista jaetun
 * server-moduulin kautta. Tarkistaa `Admin`-roolin. Ei heitä
 * ProcessingApp-virheestä, vaan palauttaa `{ ok: false }`, jotta sivu voi näyttää
 * virheilmoituksen sisältölaatikoiden sijaan.
 */
const getStatementFn = createServerFn({ method: "GET" }).handler(async (): Promise<LoadResult> => {
  const request = getRequest();
  if (!isAdmin(request)) throw forbidden();
  try {
    const { readStatement } = await import("../../../server/accessibilityStatementAdmin.server");
    return { ok: true, statement: await readStatement() };
  } catch (e) {
    logger.warn(
      `Saavutettavuusseloste (admin): haku ProcessingAppista epäonnistui: ${(e as Error)?.message ?? e}`,
    );
    return { ok: false };
  }
});

export const Route = createFileRoute("/hallinta/saavutettavuusseloste")({
  loader: () => getStatementFn(),
  component: AdminSaavutettavuusselostePage,
});

const renderedHtmlSx = {
  "& h1": { fontSize: "1.5rem", fontWeight: 700, lineHeight: 1.3, mt: 0, mb: 2 },
  "& h2": { fontSize: "1.2rem", fontWeight: 600, lineHeight: 1.4, mt: 3, mb: 1 },
  "& h3": { fontSize: "1.1rem", fontWeight: 600, lineHeight: 1.4, mt: 2, mb: 0.5 },
  "& h4": { fontSize: "1.0rem", fontWeight: 600, lineHeight: 1.4, mt: 1.5, mb: 0.5 },
  "& p": { typography: "body1", my: 1 },
  "& ul, & ol": { pl: 3 },
  "& li": { typography: "body1", mb: 0.5 },
} as const;

function AdminSaavutettavuusselostePage() {
  const { t } = useTranslation();
  const { show } = useSnackbar();
  const tp = (key: string, values?: Record<string, unknown>) =>
    t(`admin.pages.saavutettavuusseloste.${key}`, values);

  const loaded = Route.useLoaderData();
  const initial: StatementForm = loaded.ok ? loaded.statement : { fi: "", sv: "", en: "" };
  const [saved, setSaved] = useState<StatementForm>(initial);
  const [form, setForm] = useState<StatementForm>(initial);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Kieli, string>>>({});
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(!loaded.ok);
  const [confirmTemplateOpen, setConfirmTemplateOpen] = useState(false);

  const langLabel = (lang: Kieli): string => tp(`langLabel.${lang}`);

  const handleEdit = () => {
    setForm(saved);
    setFieldErrors({});
    setMode("edit");
  };

  const handleCancel = () => {
    setFieldErrors({});
    setMode("view");
  };

  // Lataa sisäänrakennettu mallipohja muokkauskenttiin. EI tallenna: admin näkee
  // sisällön ja voi muokata sitä ennen "Tallenna". Toimii ympäristöstä
  // riippumatta (esim. Azure, jossa tietokantaa ei ole siemennetty).
  const handleRestoreTemplate = () => {
    setForm({ ...DEFAULT_ACCESSIBILITY_STATEMENT });
    setFieldErrors({});
    setConfirmTemplateOpen(false);
    show(tp("toast.templateLoaded"), { severity: "info" });
  };

  const handleRefresh = async () => {
    setBusy(true);
    try {
      const res = await invokeServerFn(getStatementAdminFn);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { statement } = (await res.json()) as { statement: StatementForm };
      setSaved(statement);
      if (mode === "edit") setForm(statement);
      setLoadError(false);
      show(tp("toast.refreshed"), { severity: "success" });
    } catch {
      setMode("view");
      setLoadError(true);
      show(tp("toast.loadError"), { severity: "error" });
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const res = await invokeServerFn(saveStatementAdminFn, { data: JSON.stringify(form) });
      if (res.ok) {
        const { statement } = (await res.json()) as { statement: StatementForm };
        setSaved(statement);
        setForm(statement);
        setFieldErrors({});
        setMode("view");
        show(tp("toast.saved"), { severity: "success" });
        return;
      }
      if (res.status === 422) {
        const { fieldErrors } = (await res.json()) as {
          fieldErrors: Partial<Record<Kieli, string>>;
        };
        setFieldErrors(fieldErrors ?? {});
        show(tp("toast.validationError"), { severity: "error" });
        return;
      }
      show(tp("toast.saveError"), { severity: "error" });
    } catch {
      show(tp("toast.saveError"), { severity: "error" });
    } finally {
      setBusy(false);
    }
  };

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

      <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mt: 2, mb: 3 }}>
        {loadError ? (
          <Button
            variant="outlined"
            onClick={handleRefresh}
            disabled={busy}
            startIcon={busy ? undefined : <RefreshIcon />}
          >
            {busy ? <CircularProgress size={20} /> : tp("refresh")}
          </Button>
        ) : mode === "view" ? (
          <>
            <Button
              variant="outlined"
              onClick={handleRefresh}
              disabled={busy}
              startIcon={busy ? undefined : <RefreshIcon />}
            >
              {busy ? <CircularProgress size={20} /> : tp("refresh")}
            </Button>
            <Button
              variant="contained"
              onClick={handleEdit}
              disabled={busy}
              startIcon={<EditIcon />}
            >
              {tp("edit")}
            </Button>
          </>
        ) : (
          <>
            <Button variant="text" onClick={handleCancel} disabled={busy} startIcon={<CloseIcon />}>
              {tp("cancel")}
            </Button>
            <Button
              variant="contained"
              onClick={handleSave}
              disabled={busy}
              startIcon={busy ? undefined : <SaveIcon />}
            >
              {busy ? <CircularProgress size={20} /> : tp("save")}
            </Button>
          </>
        )}
      </Stack>

      <Divider sx={{ mb: 3 }} />

      {loadError ? (
        <ErrorState message={tp("loadError")} />
      ) : mode === "view" ? (
        <ViewMode statement={saved} langLabel={langLabel} emptyText={tp("empty")} />
      ) : (
        <EditMode
          form={form}
          fieldErrors={fieldErrors}
          onChange={(lang, value) => setForm((prev) => ({ ...prev, [lang]: value }))}
          langLabel={langLabel}
          formatHelp={tp("formatHelp")}
        />
      )}

      {mode === "edit" && !loadError && (
        <>
          <Divider sx={{ mt: 4, mb: 2 }} />
          <Button
            variant="outlined"
            color="inherit"
            startIcon={<RestartAltIcon />}
            onClick={() => setConfirmTemplateOpen(true)}
            disabled={busy}
          >
            {tp("restoreTemplate")}
          </Button>
        </>
      )}

      <Dialog open={confirmTemplateOpen} onClose={() => setConfirmTemplateOpen(false)}>
        <DialogTitle>{tp("templateDialog.title")}</DialogTitle>
        <DialogContent>
          <DialogContentText>{tp("templateDialog.body")}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmTemplateOpen(false)}>{tp("cancel")}</Button>
          <Button
            variant="contained"
            startIcon={<RestartAltIcon />}
            onClick={handleRestoreTemplate}
          >
            {tp("restoreTemplate")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

function ViewMode({
  statement,
  langLabel,
  emptyText,
}: {
  statement: StatementForm;
  langLabel: (lang: Kieli) => string;
  emptyText: string;
}) {
  return (
    <Stack spacing={3}>
      {LANGS.map((lang) => {
        const html = statement[lang]?.trim();
        return (
          <Box
            key={lang}
            sx={{
              p: 3,
              borderRadius: 2,
              bgcolor: "surfaceAlt",
              border: "1px solid",
              borderColor: "outlineVariant",
            }}
          >
            <Typography variant="h4" component="h2" sx={{ mb: 1 }}>
              {langLabel(lang)}
            </Typography>
            {html ? (
              // biome-ignore lint/security/noDangerouslySetInnerHtml: palvelimella sanitoitu seloste-HTML
              <Box sx={renderedHtmlSx} dangerouslySetInnerHTML={{ __html: statement[lang] }} />
            ) : (
              <Typography sx={{ color: "text.secondary", fontStyle: "italic" }}>
                {emptyText}
              </Typography>
            )}
          </Box>
        );
      })}
    </Stack>
  );
}

function EditMode({
  form,
  fieldErrors,
  onChange,
  langLabel,
  formatHelp,
}: {
  form: StatementForm;
  fieldErrors: Partial<Record<Kieli, string>>;
  onChange: (lang: Kieli, value: string) => void;
  langLabel: (lang: Kieli) => string;
  formatHelp: string;
}) {
  return (
    <Stack spacing={3}>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {formatHelp}
      </Typography>
      {LANGS.map((lang) => (
        <TextField
          key={lang}
          label={langLabel(lang)}
          value={form[lang]}
          onChange={(e) => onChange(lang, e.target.value)}
          error={Boolean(fieldErrors[lang])}
          helperText={fieldErrors[lang]}
          multiline
          minRows={10}
          fullWidth
          slotProps={{ htmlInput: { spellCheck: false } }}
          sx={{
            "& .MuiOutlinedInput-root": { bgcolor: "background.paper" },
            "& textarea": { fontFamily: "monospace", fontSize: "0.85rem" },
          }}
        />
      ))}
    </Stack>
  );
}
