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
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import RefreshIcon from "@mui/icons-material/Refresh";
import SaveIcon from "@mui/icons-material/Save";
import UploadIcon from "@mui/icons-material/Upload";
import {
  Box,
  Button,
  CircularProgress,
  Divider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  TEEMA_ASSET_SLOTS,
  TEEMA_MAX_ASSET_BYTES,
  type Teema,
  type TeemaAsset,
  type TeemaAssetSlot,
  type TeemaUpdate,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { getThemeAdminFn, saveThemeAdminFn } from "~/api/serverFns/admin";
import { isAdmin } from "~/auth/authUtils";
import ErrorState from "~/components/ErrorState";
import { useSnackbar } from "~/components/feedback/snackbar.context";

const COLOR_KEYS = [
  "primaryColor",
  "topBarBackgroundColor",
  "topBarTextColor",
  "pageBackground",
] as const;
type ColorKey = (typeof COLOR_KEYS)[number];
type ThemeFieldKey = ColorKey | TeemaAssetSlot;

/** Tiedostovalitsimen `accept`-attribuutti kuvapaikoittain. */
const ACCEPT: Record<TeemaAssetSlot, string> = {
  topbar: ".png,.svg,image/png,image/svg+xml",
  report: ".png,.svg,image/png,image/svg+xml",
  favicon: ".ico,.png,image/x-icon,image/vnd.microsoft.icon,image/png",
};

/** Yhden kuvapaikan muokkaustila lomakkeessa. */
type ImageDraft =
  | { action: "keep" }
  | { action: "remove" }
  | { action: "set"; mime: string; dataBase64: string; dataUri: string };

type ImageDrafts = Record<TeemaAssetSlot, ImageDraft>;
type ColorForm = Record<ColorKey, string>;

/** Latauksen tulos: onnistuessa teema, epäonnistuessa virhe (ProcessingApp alhaalla). */
type LoadResult = { ok: true; theme: Teema } | { ok: false };

function forbidden(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * Reitin SSR-loader: lukee teeman suoraan ProcessingAppista jaetun server-moduulin
 * kautta. Tarkistaa `Admin`-roolin. Ei heitä ProcessingApp-virheestä,
 * vaan palauttaa `{ ok: false }`, jotta sivu voi näyttää virheilmoituksen
 * sisältölaatikoiden sijaan.
 */
const getThemeFn = createServerFn({ method: "GET" }).handler(async (): Promise<LoadResult> => {
  const request = getRequest();
  if (!isAdmin(request)) throw forbidden();
  try {
    const { readTheme } = await import("../../../server/themeAdmin.server");
    return { ok: true, theme: await readTheme() };
  } catch (e) {
    logger.warn(`Teema (admin): haku ProcessingAppista epäonnistui: ${(e as Error)?.message ?? e}`);
    return { ok: false };
  }
});

export const Route = createFileRoute("/hallinta/teema")({
  loader: () => getThemeFn(),
  component: AdminTeemaPage,
});

function assetDataUri(asset: TeemaAsset | null): string | null {
  if (!asset) return null;
  return `data:${asset.mime};base64,${asset.dataBase64}`;
}

function colorsFromTheme(theme: Teema): ColorForm {
  return {
    primaryColor: theme.colors.primaryColor ?? "",
    topBarBackgroundColor: theme.colors.topBarBackgroundColor ?? "",
    topBarTextColor: theme.colors.topBarTextColor ?? "",
    pageBackground: theme.colors.pageBackground ?? "",
  };
}

function emptyDrafts(): ImageDrafts {
  return { topbar: { action: "keep" }, report: { action: "keep" }, favicon: { action: "keep" } };
}

function inferMime(file: File): string {
  if (file.type) return file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith(".ico")) return "image/x-icon";
  if (name.endsWith(".svg")) return "image/svg+xml";
  if (name.endsWith(".png")) return "image/png";
  return "application/octet-stream";
}

function readFileAsDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("FileReader error"));
    reader.readAsDataURL(file);
  });
}

function AdminTeemaPage() {
  const { t } = useTranslation();
  const { show } = useSnackbar();
  const tp = (key: string, values?: Record<string, unknown>) =>
    t(`admin.pages.teema.${key}`, values);

  const loaded = Route.useLoaderData();
  const initialTheme: Teema | null = loaded.ok ? loaded.theme : null;

  const [saved, setSaved] = useState<Teema | null>(initialTheme);
  const [colors, setColors] = useState<ColorForm>(
    initialTheme
      ? colorsFromTheme(initialTheme)
      : { primaryColor: "", topBarBackgroundColor: "", topBarTextColor: "", pageBackground: "" },
  );
  const [drafts, setDrafts] = useState<ImageDrafts>(emptyDrafts());
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ThemeFieldKey, string>>>({});
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(!loaded.ok);

  const resetFromTheme = (theme: Teema) => {
    setColors(colorsFromTheme(theme));
    setDrafts(emptyDrafts());
    setFieldErrors({});
  };

  const handleEdit = () => {
    if (saved) resetFromTheme(saved);
    setMode("edit");
  };

  const handleCancel = () => {
    if (saved) resetFromTheme(saved);
    setMode("view");
  };

  const handleRefresh = async () => {
    setBusy(true);
    try {
      const res = await invokeServerFn(getThemeAdminFn);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { theme } = (await res.json()) as { theme: Teema };
      setSaved(theme);
      resetFromTheme(theme);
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

  const handleColorChange = (key: ColorKey, value: string) => {
    setColors((prev) => ({ ...prev, [key]: value }));
  };

  const handleFile = async (slot: TeemaAssetSlot, file: File | null) => {
    if (!file) return;
    if (file.size > TEEMA_MAX_ASSET_BYTES[slot]) {
      setFieldErrors((prev) => ({
        ...prev,
        [slot]: tp("imageTooLarge", { kb: Math.round(TEEMA_MAX_ASSET_BYTES[slot] / 1024) }),
      }));
      return;
    }
    try {
      const dataUri = await readFileAsDataUri(file);
      const comma = dataUri.indexOf(",");
      const dataBase64 = comma >= 0 ? dataUri.slice(comma + 1) : "";
      const mime = inferMime(file);
      setDrafts((prev) => ({ ...prev, [slot]: { action: "set", mime, dataBase64, dataUri } }));
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[slot];
        return next;
      });
    } catch {
      setFieldErrors((prev) => ({ ...prev, [slot]: tp("imageReadError") }));
    }
  };

  const handleRemoveImage = (slot: TeemaAssetSlot) => {
    setDrafts((prev) => ({ ...prev, [slot]: { action: "remove" } }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[slot];
      return next;
    });
  };

  const previewFor = (slot: TeemaAssetSlot): string | null => {
    const draft = drafts[slot];
    if (draft.action === "set") return draft.dataUri;
    if (draft.action === "remove") return null;
    return saved ? assetDataUri(saved.logo[slot]) : null;
  };

  const buildPayload = (): TeemaUpdate => {
    const logo: TeemaUpdate["logo"] = {
      topbar: draftToAction(drafts.topbar),
      report: draftToAction(drafts.report),
      favicon: draftToAction(drafts.favicon),
    };
    return {
      colors: {
        primaryColor: emptyToNull(colors.primaryColor),
        topBarBackgroundColor: emptyToNull(colors.topBarBackgroundColor),
        topBarTextColor: emptyToNull(colors.topBarTextColor),
        pageBackground: emptyToNull(colors.pageBackground),
      },
      logo,
    };
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const res = await invokeServerFn(saveThemeAdminFn, { data: JSON.stringify(buildPayload()) });
      if (res.ok) {
        const { theme } = (await res.json()) as { theme: Teema };
        setSaved(theme);
        resetFromTheme(theme);
        setMode("view");
        show(tp("toast.saved"), { severity: "success" });
        return;
      }
      if (res.status === 422) {
        const { fieldErrors: fe, formError } = (await res.json()) as {
          fieldErrors?: Partial<Record<ThemeFieldKey, string>>;
          formError?: string;
        };
        setFieldErrors(fe ?? {});
        show(formError ?? tp("toast.validationError"), { severity: "error" });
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
        <ViewMode theme={saved} tp={tp} />
      ) : (
        <EditMode
          colors={colors}
          drafts={drafts}
          fieldErrors={fieldErrors}
          previewFor={previewFor}
          onColorChange={handleColorChange}
          onFile={handleFile}
          onRemoveImage={handleRemoveImage}
          tp={tp}
        />
      )}
    </Box>
  );
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function draftToAction(draft: ImageDraft): TeemaUpdate["logo"]["topbar"] {
  if (draft.action === "set") {
    return { action: "set", mime: draft.mime, dataBase64: draft.dataBase64 };
  }
  return { action: draft.action };
}

const boxSx = {
  p: 3,
  borderRadius: 2,
  bgcolor: "surfaceAlt",
  border: "1px solid",
  borderColor: "outlineVariant",
} as const;

const previewSx = {
  width: 120,
  height: 64,
  objectFit: "contain",
  borderRadius: 1,
  border: "1px solid",
  borderColor: "outlineVariant",
  bgcolor: "background.paper",
  p: 0.5,
} as const;

/**
 * Kuvan esikatselun taustaväri piirretään samalla värillä kuin missä kuva oikeasti
 * näkyy, jotta esim. vaalea logo ei katoa valkoiselle:
 * - `topbar`: Yläpalkin taustaväri → pääväri → oletus (vrt. `TopBar.tsx`
 *   `backgroundColor ?? primary.main`),
 * - `report`: Sivun taustaväri → oletus (raportti renderöidään sivun taustalle),
 * - `favicon`: kiinteä vaalea harmaa (#F6F6F6), riippumaton teeman väreistä.
 */
const FAVICON_PREVIEW_BG = "#F6F6F6";

function previewBg(
  slot: TeemaAssetSlot,
  colors:
    | {
        topBarBackgroundColor?: string | null;
        primaryColor?: string | null;
        pageBackground?: string | null;
      }
    | null
    | undefined,
): string {
  const hex = (v: string | null | undefined): v is string =>
    typeof v === "string" && /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(v);
  if (slot === "topbar") {
    const tb = colors?.topBarBackgroundColor;
    if (hex(tb)) return tb;
    const pc = colors?.primaryColor;
    if (hex(pc)) return pc;
  } else if (slot === "report") {
    const pb = colors?.pageBackground;
    if (hex(pb)) return pb;
  } else if (slot === "favicon") {
    return FAVICON_PREVIEW_BG;
  }
  return "background.paper";
}

type Tp = (key: string, values?: Record<string, unknown>) => string;

function ColorSwatch({ value }: { value: string | null }) {
  if (!value) return null;
  return (
    <Box
      sx={{
        width: 24,
        height: 24,
        borderRadius: 0.5,
        border: "1px solid",
        borderColor: "outlineVariant",
        bgcolor: value,
        flexShrink: 0,
      }}
    />
  );
}

function ViewMode({ theme, tp }: { theme: Teema | null; tp: Tp }) {
  return (
    <Stack spacing={3}>
      <Box sx={boxSx}>
        <Typography variant="h4" component="h2" sx={{ mb: 2 }}>
          {tp("colorsTitle")}
        </Typography>
        <Stack spacing={1.5}>
          {COLOR_KEYS.map((key) => {
            const value = theme?.colors[key] ?? null;
            return (
              <Stack key={key} direction="row" spacing={2} alignItems="center">
                <Typography sx={{ minWidth: 220, fontWeight: 500 }}>
                  {tp(`colors.${key}`)}
                </Typography>
                <ColorSwatch value={value} />
                <Typography
                  sx={{
                    color: value ? "text.primary" : "text.secondary",
                    fontFamily: value ? "monospace" : undefined,
                  }}
                >
                  {value ?? tp("notSet")}
                </Typography>
              </Stack>
            );
          })}
        </Stack>
      </Box>

      <Box sx={boxSx}>
        <Typography variant="h4" component="h2" sx={{ mb: 2 }}>
          {tp("logosTitle")}
        </Typography>
        <Stack spacing={2.5}>
          {TEEMA_ASSET_SLOTS.map((slot) => {
            const uri = theme ? assetDataUri(theme.logo[slot]) : null;
            return (
              <Stack key={slot} direction="row" spacing={2} alignItems="center">
                <Typography sx={{ minWidth: 220, fontWeight: 500 }}>
                  {tp(`images.${slot}`)}
                </Typography>
                {uri ? (
                  <Box
                    component="img"
                    src={uri}
                    alt={tp(`images.${slot}`)}
                    sx={{ ...previewSx, bgcolor: previewBg(slot, theme?.colors) }}
                  />
                ) : (
                  <Typography sx={{ color: "text.secondary", fontStyle: "italic" }}>
                    {tp("noImage")}
                  </Typography>
                )}
              </Stack>
            );
          })}
        </Stack>
      </Box>
    </Stack>
  );
}

function EditMode({
  colors,
  drafts,
  fieldErrors,
  previewFor,
  onColorChange,
  onFile,
  onRemoveImage,
  tp,
}: {
  colors: ColorForm;
  drafts: ImageDrafts;
  fieldErrors: Partial<Record<ThemeFieldKey, string>>;
  previewFor: (slot: TeemaAssetSlot) => string | null;
  onColorChange: (key: ColorKey, value: string) => void;
  onFile: (slot: TeemaAssetSlot, file: File | null) => void;
  onRemoveImage: (slot: TeemaAssetSlot) => void;
  tp: Tp;
}) {
  const isHex = (v: string) => /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(v);
  return (
    <Stack spacing={3}>
      <Box sx={boxSx}>
        <Typography variant="h4" component="h2" sx={{ mb: 1 }}>
          {tp("colorsTitle")}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 2 }}>
          {tp("colorHelp")}
        </Typography>
        <Stack spacing={2}>
          {COLOR_KEYS.map((key) => {
            const value = colors[key];
            return (
              <Stack
                key={key}
                direction={{ handheld: "column", desktop: "row" }}
                spacing={2}
                alignItems={{ handheld: "stretch", desktop: "center" }}
              >
                <Typography sx={{ minWidth: 220, fontWeight: 500 }}>
                  {tp(`colors.${key}`)}
                </Typography>
                <Box
                  component="input"
                  type="color"
                  aria-label={tp(`colors.${key}`)}
                  value={isHex(value) ? value : "#ffffff"}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    onColorChange(key, e.target.value)
                  }
                  sx={{
                    width: 48,
                    height: 40,
                    p: 0,
                    border: "1px solid",
                    borderColor: "outlineVariant",
                    borderRadius: 1,
                    bgcolor: "background.paper",
                    cursor: "pointer",
                  }}
                />
                <TextField
                  value={value}
                  onChange={(e) => onColorChange(key, e.target.value)}
                  placeholder="#rrggbb"
                  error={Boolean(fieldErrors[key])}
                  helperText={fieldErrors[key]}
                  size="small"
                  sx={{
                    maxWidth: 200,
                    "& .MuiOutlinedInput-root": { bgcolor: "background.paper" },
                    "& input": { fontFamily: "monospace" },
                  }}
                />
              </Stack>
            );
          })}
        </Stack>
      </Box>

      <Box sx={boxSx}>
        <Typography variant="h4" component="h2" sx={{ mb: 2 }}>
          {tp("logosTitle")}
        </Typography>
        <Stack spacing={3}>
          {TEEMA_ASSET_SLOTS.map((slot) => {
            const preview = previewFor(slot);
            const removed = drafts[slot].action === "remove";
            return (
              <Box key={slot}>
                <Stack
                  direction={{ handheld: "column", desktop: "row" }}
                  spacing={2}
                  alignItems={{ handheld: "stretch", desktop: "center" }}
                >
                  <Box sx={{ minWidth: 220 }}>
                    <Typography sx={{ fontWeight: 500 }}>{tp(`images.${slot}`)}</Typography>
                    <Typography variant="body2" sx={{ color: "text.secondary" }}>
                      {tp(`imageHelp.${slot}`)}
                    </Typography>
                  </Box>
                  {preview ? (
                    <Box
                      component="img"
                      src={preview}
                      alt={tp(`images.${slot}`)}
                      sx={{ ...previewSx, bgcolor: previewBg(slot, colors) }}
                    />
                  ) : (
                    <Typography
                      sx={{ color: "text.secondary", fontStyle: "italic", minWidth: 120 }}
                    >
                      {removed ? tp("imageRemoved") : tp("noImage")}
                    </Typography>
                  )}
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Button component="label" variant="outlined" startIcon={<UploadIcon />}>
                      {tp("upload")}
                      <input
                        type="file"
                        hidden
                        accept={ACCEPT[slot]}
                        onChange={(e) => {
                          onFile(slot, e.target.files?.[0] ?? null);
                          e.target.value = "";
                        }}
                      />
                    </Button>
                    {preview && (
                      <Button
                        variant="text"
                        color="error"
                        startIcon={<DeleteIcon />}
                        onClick={() => onRemoveImage(slot)}
                      >
                        {tp("removeImage")}
                      </Button>
                    )}
                  </Stack>
                </Stack>
                {fieldErrors[slot] && (
                  <Typography variant="body2" sx={{ color: "error.main", mt: 0.5 }}>
                    {fieldErrors[slot]}
                  </Typography>
                )}
              </Box>
            );
          })}
        </Stack>
      </Box>
    </Stack>
  );
}
