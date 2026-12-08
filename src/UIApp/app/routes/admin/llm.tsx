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
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import RefreshIcon from "@mui/icons-material/Refresh";
import SaveIcon from "@mui/icons-material/Save";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  isValidLlmEndpoint,
  LLM_REASONING_EFFORTS,
  LLM_TIMEOUT_MULTIPLIER_MAX,
  LLM_TIMEOUT_MULTIPLIER_MIN,
  type LlmAsetukset,
  type LlmAsetuksetUpdate,
  type LlmReasoningEffort,
  type LlmTestResponse,
  type LlmTestTarget,
  normalizeLlmEndpoint,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import {
  getLlmAsetuksetAdminFn,
  saveLlmAsetuksetAdminFn,
  testLlmAdminFn,
} from "~/api/serverFns/admin";
import { isAdmin } from "~/auth/authUtils";
import ErrorState from "~/components/ErrorState";
import { useSnackbar } from "~/components/feedback/snackbar.context";

/**
 * Kovakoodatut ihanneajat (ms), joita vasten käyttäjä voi verrata testikutsun
 * suoritusaikaa. Eivät vaikuta toimintaan — pelkkä viitearvo UI:ssa.
 */
const IDEAL_MS: Record<LlmTestTarget, number> = {
  chat: 3_000,
  think: 7_000,
};

type LoadResult = { ok: true; asetukset: LlmAsetukset } | { ok: false };

function forbidden(): Response {
  return new Response(JSON.stringify({ error: "Forbidden" }), {
    status: 403,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * Reitin SSR-loader: lukee LLM-asetukset ProcessingAppista jaetun server-moduulin
 * kautta. Tarkistaa `Admin`-roolin. Ei heitä ProcessingApp-virheestä,
 * vaan palauttaa `{ ok: false }`, jotta sivu voi näyttää virheilmoituksen.
 */
const getLlmFn = createServerFn({ method: "GET" }).handler(async (): Promise<LoadResult> => {
  const request = getRequest();
  if (!isAdmin(request)) throw forbidden();
  try {
    const { entraHeaders } = await import("~/auth/serverAuth");
    const { readLlmAsetukset } = await import("../../../server/llmAsetuksetAdmin.server");
    return { ok: true, asetukset: await readLlmAsetukset(entraHeaders(request)) };
  } catch (e) {
    logger.warn(`LLM (admin): haku ProcessingAppista epäonnistui: ${(e as Error)?.message ?? e}`);
    return { ok: false };
  }
});

export const Route = createFileRoute("/hallinta/llm")({
  loader: () => getLlmFn(),
  component: AdminLlmPage,
});

/** Lomakkeen tila (merkkijonoina, jotta tyhjät/keskeneräiset arvot ovat mahdollisia). */
type LlmForm = {
  endpoint: string;
  apiKey: string;
  chatModel: string;
  chatReasoningEffort: string;
  thinkModel: string;
  thinkReasoningEffort: string;
  timeoutMultiplier: string;
};

function formFromAsetukset(a: LlmAsetukset): LlmForm {
  return {
    endpoint: a.endpoint,
    apiKey: a.apiKey,
    chatModel: a.chatModel,
    chatReasoningEffort: a.chatReasoningEffort ?? "",
    thinkModel: a.thinkModel,
    thinkReasoningEffort: a.thinkReasoningEffort ?? "",
    timeoutMultiplier: String(a.timeoutMultiplier),
  };
}

const EMPTY_FORM: LlmForm = {
  endpoint: "",
  apiKey: "",
  chatModel: "",
  chatReasoningEffort: "",
  thinkModel: "",
  thinkReasoningEffort: "",
  timeoutMultiplier: "1",
};

function effortFromString(value: string): LlmReasoningEffort | null {
  return value === "" ? null : (value as LlmReasoningEffort);
}

/**
 * Peittää API-avaimen näkymätilassa muotoon `xxxx....xxxx` (näyttää vain neljä
 * ensimmäistä ja viimeistä merkkiä). Muokkaustilassa näytetään koko avain.
 * Lyhyet avaimet peitetään kokonaan.
 */
function maskApiKey(key: string): string {
  const k = key.trim();
  if (!k) return "";
  const visible = 4;
  if (k.length <= visible * 2) return "•".repeat(k.length);
  return `${k.slice(0, visible)}....${k.slice(-visible)}`;
}

/** Yksittäisen testin tila. */
type TestState = {
  running: boolean;
  result?: LlmTestResponse;
  error?: string;
};

type TestStates = Record<LlmTestTarget, TestState>;

const EMPTY_TESTS: TestStates = {
  chat: { running: false },
  think: { running: false },
};

function AdminLlmPage() {
  const { t } = useTranslation();
  const { show } = useSnackbar();
  const tp = (key: string, values?: Record<string, unknown>) => t(`admin.pages.llm.${key}`, values);

  const loaded = Route.useLoaderData();
  const initial: LlmAsetukset | null = loaded.ok ? loaded.asetukset : null;

  const [saved, setSaved] = useState<LlmAsetukset | null>(initial);
  const [form, setForm] = useState<LlmForm>(initial ? formFromAsetukset(initial) : EMPTY_FORM);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [timeoutError, setTimeoutError] = useState<string | null>(null);
  const [endpointError, setEndpointError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(!loaded.ok);
  const [tests, setTests] = useState<TestStates>(EMPTY_TESTS);

  const isEditing = mode === "edit";
  // Piilotettu avain (ProcessingAppin `OPENAI_HIDE_API_KEY`): avainta ei lähetetä
  // selaimelle lainkaan, joten kenttä pidetään tyhjänä myös muokkaustilassa.
  const apiKeyHidden = saved?.apiKeyHidden ?? false;
  const apiKeySet = saved?.apiKeySet ?? false;
  const apiKeyMasked = saved?.apiKeyMasked ?? "";

  const setField = (key: keyof LlmForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleEdit = () => {
    if (saved) setForm(formFromAsetukset(saved));
    setTimeoutError(null);
    setEndpointError(null);
    setMode("edit");
  };

  const handleCancel = () => {
    if (saved) setForm(formFromAsetukset(saved));
    setTimeoutError(null);
    setEndpointError(null);
    setMode("view");
  };

  const handleRefresh = async () => {
    setBusy(true);
    try {
      const res = await invokeServerFn(getLlmAsetuksetAdminFn);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { asetukset } = (await res.json()) as { asetukset: LlmAsetukset };
      setSaved(asetukset);
      setForm(formFromAsetukset(asetukset));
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

  /** Validoi aikakatkaisukertoimen ja palauttaa numeron tai null (virhe asetettu). */
  const validatedTimeout = (): number | null => {
    const n = Number(form.timeoutMultiplier.replace(",", "."));
    if (!Number.isFinite(n) || n < LLM_TIMEOUT_MULTIPLIER_MIN || n > LLM_TIMEOUT_MULTIPLIER_MAX) {
      setTimeoutError(
        tp("timeoutRange", { min: LLM_TIMEOUT_MULTIPLIER_MIN, max: LLM_TIMEOUT_MULTIPLIER_MAX }),
      );
      return null;
    }
    setTimeoutError(null);
    return n;
  };

  /** Validoi endpointin; tyhjä ok, muuten pitää päättyä `/v1` tai `/v1/`. */
  const validatedEndpoint = (): string | null => {
    const raw = form.endpoint.trim();
    if (!isValidLlmEndpoint(raw)) {
      setEndpointError(tp("endpointInvalid"));
      return null;
    }
    setEndpointError(null);
    return normalizeLlmEndpoint(raw);
  };

  const buildPayload = (endpoint: string, timeoutMultiplier: number): LlmAsetuksetUpdate => ({
    endpoint,
    apiKey: form.apiKey.trim(),
    chatModel: form.chatModel.trim(),
    chatReasoningEffort: effortFromString(form.chatReasoningEffort),
    thinkModel: form.thinkModel.trim(),
    thinkReasoningEffort: effortFromString(form.thinkReasoningEffort),
    timeoutMultiplier,
  });

  const handleSave = async () => {
    const endpoint = validatedEndpoint();
    const timeout = validatedTimeout();
    if (endpoint === null || timeout === null) {
      show(tp("toast.validationError"), { severity: "error" });
      return;
    }
    setBusy(true);
    try {
      const res = await invokeServerFn(saveLlmAsetuksetAdminFn, {
        data: JSON.stringify(buildPayload(endpoint, timeout)),
      });
      if (res.ok) {
        const { asetukset } = (await res.json()) as { asetukset: LlmAsetukset };
        setSaved(asetukset);
        setForm(formFromAsetukset(asetukset));
        setMode("view");
        show(tp("toast.saved"), { severity: "success" });
        return;
      }
      if (res.status === 422) {
        const { formError } = (await res.json()) as { formError?: string };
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

  /** Aikakatkaisukerroin testiä varten: rajataan sallittuun väliin (ei relevantti testissä). */
  const timeoutForTest = (): number => {
    const n = Number(form.timeoutMultiplier.replace(",", "."));
    if (!Number.isFinite(n)) return 1;
    return Math.min(Math.max(n, LLM_TIMEOUT_MULTIPLIER_MIN), LLM_TIMEOUT_MULTIPLIER_MAX);
  };

  const runTest = async (target: LlmTestTarget) => {
    const endpoint = validatedEndpoint();
    if (endpoint === null) {
      show(tp("toast.validationError"), { severity: "error" });
      return;
    }
    setTests((prev) => ({ ...prev, [target]: { running: true } }));
    try {
      const res = await invokeServerFn(testLlmAdminFn, {
        data: JSON.stringify({ target, config: buildPayload(endpoint, timeoutForTest()) }),
      });
      if (!res.ok) {
        setTests((prev) => ({
          ...prev,
          [target]: { running: false, error: tp("test.requestFailed") },
        }));
        show(tp("toast.testError"), { severity: "error" });
        return;
      }
      const { result } = (await res.json()) as { result: LlmTestResponse };
      setTests((prev) => ({ ...prev, [target]: { running: false, result } }));
    } catch {
      setTests((prev) => ({
        ...prev,
        [target]: { running: false, error: tp("test.requestFailed") },
      }));
      show(tp("toast.testError"), { severity: "error" });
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
      ) : (
        <Stack spacing={3}>
          <SettingsCard
            form={form}
            disabled={!isEditing}
            apiKeyHidden={apiKeyHidden}
            apiKeySet={apiKeySet}
            apiKeyMasked={apiKeyMasked}
            timeoutError={timeoutError}
            endpointError={endpointError}
            onChange={setField}
            tp={tp}
          />
          <TestsCard tests={tests} onRun={runTest} tp={tp} />
        </Stack>
      )}
    </Box>
  );
}

const boxSx = {
  p: 3,
  borderRadius: 2,
  bgcolor: "surfaceAlt",
  border: "1px solid",
  borderColor: "outlineVariant",
} as const;

const inputSx = {
  maxWidth: 520,
  "& .MuiOutlinedInput-root": { bgcolor: "background.paper" },
} as const;

type Tp = (key: string, values?: Record<string, unknown>) => string;

/** Tunnettu virhekoodi käännetään; muuten näytetään yleinen otsikko + tekninen viesti. */
function testivirheTeksti(result: LlmTestResponse, tp: Tp): string {
  if (result.errorCode) return tp(`test.errors.${result.errorCode}`);
  return result.error ? `${tp("test.llmError")}: ${result.error}` : tp("test.llmError");
}

function SettingsCard({
  form,
  disabled,
  apiKeyHidden,
  apiKeySet,
  apiKeyMasked,
  timeoutError,
  endpointError,
  onChange,
  tp,
}: {
  form: LlmForm;
  disabled: boolean;
  apiKeyHidden: boolean;
  apiKeySet: boolean;
  apiKeyMasked: string;
  timeoutError: string | null;
  endpointError: string | null;
  onChange: (key: keyof LlmForm, value: string) => void;
  tp: Tp;
}) {
  return (
    <Box sx={boxSx}>
      <Typography variant="h4" component="h2" sx={{ mb: 1 }}>
        {tp("settingsTitle")}
      </Typography>
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 3 }}>
        {tp("settingsHelp")}
      </Typography>

      <Stack spacing={2.5}>
        <TextField
          label={tp("fields.endpoint")}
          value={form.endpoint}
          onChange={(e) => onChange("endpoint", e.target.value)}
          disabled={disabled}
          fullWidth
          size="small"
          placeholder="https://...cognitiveservices.azure.com/openai/v1/"
          error={Boolean(endpointError)}
          helperText={endpointError ?? tp("endpointHelp")}
          sx={inputSx}
        />
        <TextField
          label={tp("fields.apiKey")}
          value={
            apiKeyHidden
              ? disabled
                ? apiKeyMasked
                : form.apiKey
              : disabled
                ? maskApiKey(form.apiKey)
                : form.apiKey
          }
          onChange={(e) => onChange("apiKey", e.target.value)}
          disabled={disabled}
          fullWidth
          size="small"
          placeholder={apiKeyHidden ? tp("apiKeyHiddenPlaceholder") : undefined}
          helperText={
            apiKeyHidden
              ? tp(apiKeySet ? "apiKeyHiddenSet" : "apiKeyHiddenUnset")
              : disabled
                ? tp("apiKeyMaskedHelp")
                : tp("apiKeyEditHelp")
          }
          sx={{ ...inputSx, "& input": { fontFamily: "monospace" } }}
        />

        <Divider flexItem sx={{ my: 0.5 }} />
        <Typography variant="h4" component="h3" sx={{ fontSize: 18 }}>
          {tp("chatTitle")}
        </Typography>
        <TextField
          label={tp("fields.chatModel")}
          value={form.chatModel}
          onChange={(e) => onChange("chatModel", e.target.value)}
          disabled={disabled}
          fullWidth
          size="small"
          sx={inputSx}
        />
        <EffortSelect
          label={tp("fields.chatReasoningEffort")}
          value={form.chatReasoningEffort}
          disabled={disabled}
          onChange={(v) => onChange("chatReasoningEffort", v)}
          tp={tp}
        />

        <Divider flexItem sx={{ my: 0.5 }} />
        <Typography variant="h4" component="h3" sx={{ fontSize: 18 }}>
          {tp("thinkTitle")}
        </Typography>
        <TextField
          label={tp("fields.thinkModel")}
          value={form.thinkModel}
          onChange={(e) => onChange("thinkModel", e.target.value)}
          disabled={disabled}
          fullWidth
          size="small"
          sx={inputSx}
        />
        <EffortSelect
          label={tp("fields.thinkReasoningEffort")}
          value={form.thinkReasoningEffort}
          disabled={disabled}
          onChange={(v) => onChange("thinkReasoningEffort", v)}
          tp={tp}
        />

        <Divider flexItem sx={{ my: 0.5 }} />
        <TextField
          label={tp("fields.timeoutMultiplier")}
          value={form.timeoutMultiplier}
          onChange={(e) => onChange("timeoutMultiplier", e.target.value)}
          disabled={disabled}
          size="small"
          error={Boolean(timeoutError)}
          helperText={
            timeoutError ??
            tp("timeoutHelp", {
              min: LLM_TIMEOUT_MULTIPLIER_MIN,
              max: LLM_TIMEOUT_MULTIPLIER_MAX,
            })
          }
          sx={{ maxWidth: 220, "& .MuiOutlinedInput-root": { bgcolor: "background.paper" } }}
        />
      </Stack>
    </Box>
  );
}

function EffortSelect({
  label,
  value,
  disabled,
  onChange,
  tp,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  tp: Tp;
}) {
  return (
    <TextField
      select
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      size="small"
      sx={{ maxWidth: 260, "& .MuiOutlinedInput-root": { bgcolor: "background.paper" } }}
    >
      <MenuItem value="">{tp("reasoningNone")}</MenuItem>
      {LLM_REASONING_EFFORTS.map((effort) => (
        <MenuItem key={effort} value={effort}>
          {effort}
        </MenuItem>
      ))}
    </TextField>
  );
}

function TestsCard({
  tests,
  onRun,
  tp,
}: {
  tests: TestStates;
  onRun: (target: LlmTestTarget) => void;
  tp: Tp;
}) {
  return (
    <Box sx={boxSx}>
      <Typography variant="h4" component="h2" sx={{ mb: 1 }}>
        {tp("testsTitle")}
      </Typography>
      <Typography variant="body2" sx={{ color: "text.secondary", mb: 3 }}>
        {tp("testsHelp")}
      </Typography>

      <Stack spacing={3}>
        <TestBlock target="chat" state={tests.chat} onRun={onRun} tp={tp} />
        <Divider flexItem />
        <TestBlock target="think" state={tests.think} onRun={onRun} tp={tp} />
      </Stack>
    </Box>
  );
}

function TestBlock({
  target,
  state,
  onRun,
  tp,
}: {
  target: LlmTestTarget;
  state: TestState;
  onRun: (target: LlmTestTarget) => void;
  tp: Tp;
}) {
  const idealMs = IDEAL_MS[target];
  const result = state.result;
  const slow = result?.ok ? result.elapsedMs > idealMs : false;

  return (
    <Box>
      <Stack
        direction={{ handheld: "column", desktop: "row" }}
        spacing={2}
        alignItems={{ handheld: "stretch", desktop: "center" }}
        sx={{ mb: result || state.error ? 2 : 0 }}
      >
        <Typography sx={{ minWidth: 160, fontWeight: 600 }}>{tp(`test.${target}Title`)}</Typography>
        <Button
          variant="outlined"
          onClick={() => onRun(target)}
          disabled={state.running}
          startIcon={state.running ? <CircularProgress size={18} /> : <PlayArrowIcon />}
        >
          {state.running ? tp("test.running") : tp("test.run")}
        </Button>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {tp("test.ideal", { seconds: (idealMs / 1000).toFixed(0) })}
        </Typography>
      </Stack>

      {state.error && <Alert severity="error">{state.error}</Alert>}

      {result && (
        <Stack spacing={1.5}>
          {!result.ok && <Alert severity="error">{testivirheTeksti(result, tp)}</Alert>}
          {result.errorCode !== "missing_api_key" && (
            <>
              <ResultRow label={tp("test.modelLabel")} value={result.model} mono />
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                  {tp("test.elapsedLabel")}
                </Typography>
                <Alert severity={slow ? "warning" : "success"} sx={{ py: 0 }}>
                  {tp("test.elapsedValue", {
                    seconds: (result.elapsedMs / 1000).toFixed(1),
                    ms: result.elapsedMs,
                  })}
                  {" — "}
                  {slow
                    ? tp("test.slowerThanIdeal", { seconds: (idealMs / 1000).toFixed(0) })
                    : tp("test.withinIdeal", { seconds: (idealMs / 1000).toFixed(0) })}
                </Alert>
              </Box>
              <ResultBlock label={tp("test.promptLabel")} value={result.prompt} />
              {result.ok && (
                <ResultBlock label={tp("test.responseLabel")} value={result.response} />
              )}
            </>
          )}
        </Stack>
      )}
    </Box>
  );
}

function ResultRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <Stack direction="row" spacing={1.5} alignItems="baseline">
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontFamily: mono ? "monospace" : undefined }}>
        {value}
      </Typography>
    </Stack>
  );
}

function ResultBlock({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
        {label}
      </Typography>
      <Box
        sx={{
          p: 1.5,
          borderRadius: 1,
          border: "1px solid",
          borderColor: "outlineVariant",
          bgcolor: "background.paper",
          whiteSpace: "pre-wrap",
          fontSize: 14,
        }}
      >
        {value || "—"}
      </Box>
    </Box>
  );
}
