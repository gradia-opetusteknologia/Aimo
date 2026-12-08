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

/**
 * Tutkinnon ePerusteet-päivityksen itemoitu diff-dialogi. Näyttää ennen
 * päivityksen käyttöönottoa, mitä osaamisaloja, tutkinnon osia ja
 * tutkintonimikkeitä lisättäisiin/poistettaisiin sekä mitkä metatiedot
 * muuttuisivat. Vahvistettaessa päivittää tutkinnon perusteen (ja TOTSUn, jos
 * valittu) ja sovittaa kaikkien profiilien valinnat.
 */

import AddIcon from "@mui/icons-material/Add";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import RemoveIcon from "@mui/icons-material/Remove";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type {
  AdminTutkintoListItem,
  Kieli,
  LocalizedString,
  PaivitysDiffAikaleimat,
  PaivitysDiffKohde,
  PaivitysDiffMuutos,
  TutkintoPaivitysDiff,
} from "@ostu/models";
import { resolveLocalizedString } from "@ostu/models";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import { getTutkintoDiffAdminFn, refreshTutkintoAdminFn } from "~/api/serverFns/adminTutkinnot";
import { useFeatureFlags } from "~/utils/featureFlags";
import {
  resolveDiffHelper,
  TOTSU_SKENAARIOT,
  TUTKINTO_SKENAARIOT,
} from "~/views/admin/paivitysDiffHelper";

type Props = {
  open: boolean;
  tutkinto: AdminTutkintoListItem | null;
  onClose: () => void;
  /** Kutsutaan onnistuneen päivityksen jälkeen. */
  onApplied: () => void;
};

export default function PaivitysDiffDialog({ open, tutkinto, onClose, onApplied }: Props) {
  const { t, i18n } = useTranslation();
  // Kehittäjän apuväline (HELPER_SHOW_TUTKINNOT_DIFF_FIXTURES): kun päällä,
  // dialogissa voi simuloida palvelimen diff-viestejä kaikkien tapausten
  // testaamiseksi. Oletuksena pois; käytä `?helpers=on` tai env-lippua.
  const { showTutkinnotDiffFixtures: helperEnabled } = useFeatureFlags();
  const lang = (i18n.language || "fi").slice(0, 2) as Kieli;
  const tp = useCallback(
    (key: string, values?: Record<string, unknown>) =>
      t(`admin.pages.tutkinnot.diffDialog.${key}`, values),
    [t],
  );
  const loc = useCallback(
    (s: LocalizedString | null | undefined) => resolveLocalizedString(s, lang),
    [lang],
  );

  const [diff, setDiff] = useState<TutkintoPaivitysDiff | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const tutkintoId = tutkinto?.id ?? null;
  const totsuId = tutkinto?.totsuId ?? null;
  const onTotsu = totsuId != null;

  // Kehittäjän apuväline: erilliset valinnat tutkinto- ja TOTSU-sarakkeille.
  // Kun helper on päällä, dialogi simuloi aina palvelimen viestiä; oletus on
  // "ei-muutoksia" (tyhjä diff). TOTSU-valinta otetaan huomioon vain jos
  // tutkinnolla on TOTSU.
  const [tutkintoScenario, setTutkintoScenario] = useState("ei-muutoksia");
  const [totsuScenario, setTotsuScenario] = useState("ei-muutoksia");
  const effectiveTotsuScenario = onTotsu ? totsuScenario : null;
  const simuloitu = helperEnabled;

  // Palauta kehittäjän testitila oletukseen kun dialogi suljetaan, jotta
  // seuraava avaus alkaa puhtaalta pöydältä.
  useEffect(() => {
    if (!open) {
      setTutkintoScenario("ei-muutoksia");
      setTotsuScenario("ei-muutoksia");
    }
  }, [open]);

  useEffect(() => {
    if (!open || !tutkintoId) return;
    let cancelled = false;
    setDiff(null);
    setLoading(true);
    setLoadError(false);
    setApplyError(null);

    // Kehittäjän apuväline: korvaa palvelinhaku simuloidulla viestillä, jotta
    // kaikki diff-tapaukset (ml. lataus- ja virhetilat) voidaan testata UI:ssa.
    if (helperEnabled) {
      const sim = resolveDiffHelper(tutkintoId, tutkintoScenario, effectiveTotsuScenario);
      if (sim.kind === "loading") return; // jää lataustilaan
      if (sim.kind === "loadError") {
        setLoading(false);
        setLoadError(true);
        return;
      }
      setDiff(sim.diff);
      setLoading(false);
      return;
    }

    void (async () => {
      try {
        const res = await invokeServerFn(getTutkintoDiffAdminFn, {
          data: JSON.stringify({ tutkintoId }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { diff: d } = (await res.json()) as { diff: TutkintoPaivitysDiff };
        if (!cancelled) setDiff(d);
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, tutkintoId, helperEnabled, tutkintoScenario, effectiveTotsuScenario]);

  const handleConfirm = async () => {
    if (!tutkintoId) return;
    // Simuloidussa skenaariossa ei kirjoiteta palvelimelle: vahvistus vain
    // sulkee dialogin onnistumispolulla, jotta jatkokäsittely on testattavissa.
    if (simuloitu) {
      onApplied();
      return;
    }
    setApplying(true);
    setApplyError(null);
    try {
      const perusteRes = await invokeServerFn(refreshTutkintoAdminFn, {
        data: JSON.stringify({ tutkintoId, kind: "peruste" }),
      });
      if (!perusteRes.ok) throw new Error(`HTTP ${perusteRes.status}`);
      if (totsuId) {
        const totsuRes = await invokeServerFn(refreshTutkintoAdminFn, {
          data: JSON.stringify({ tutkintoId, kind: "totsu" }),
        });
        if (!totsuRes.ok) throw new Error(`HTTP ${totsuRes.status}`);
      }
      onApplied();
    } catch {
      setApplyError(tp("refreshError"));
    } finally {
      setApplying(false);
    }
  };

  const noChanges = diff?.eiMuutoksia === true && !diff?.virhe;

  return (
    <Dialog
      open={open}
      onClose={applying ? undefined : onClose}
      maxWidth={diff?.totsu ? "lg" : "md"}
      fullWidth
      scroll="paper"
    >
      <DialogTitle>{tp("title")}</DialogTitle>
      <DialogContent dividers>
        <DialogContentText sx={{ mb: 2 }}>{tp("intro")}</DialogContentText>

        {applyError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {applyError}
          </Alert>
        )}

        {loading ? (
          <Box
            sx={{ display: "flex", alignItems: "center", gap: 1, py: 3, justifyContent: "center" }}
          >
            <CircularProgress size={24} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {tp("loading")}
            </Typography>
          </Box>
        ) : loadError ? (
          <Alert severity="error" variant="outlined">
            {tp("loadError")}
          </Alert>
        ) : diff?.virhe ? (
          <Alert severity="error" variant="outlined">
            {diff.virhe}
          </Alert>
        ) : diff ? (
          <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems="stretch">
            <DiffColumn
              title={tp("tutkintoColumn")}
              flex={1}
              tp={tp}
              ajanTasalla={perusteEiMuutoksia(diff)}
            >
              <AikaleimatSection tp={tp} aikaleimat={diff.aikaleimat} />
              <DiffKohdeSection title={tp("osaamisalat")} kohde={diff.osaamisalat} loc={loc} />
              <DiffKohdeSection title={tp("tutkinnonOsat")} kohde={diff.tutkinnonOsat} loc={loc} />
              <DiffKohdeSection
                title={tp("tutkintonimikkeet")}
                kohde={diff.tutkintonimikkeet}
                loc={loc}
              />
              <MetatiedotSection
                tp={tp}
                title={tp("metatiedot")}
                rows={[
                  { label: tp("metaNimi"), muutos: diff.metatiedot.nimi },
                  { label: tp("metaDiaarinumero"), muutos: diff.metatiedot.diaarinumero },
                  { label: tp("metaVoimassaoloLoppuu"), muutos: diff.metatiedot.voimassaoloLoppuu },
                ]}
              />
            </DiffColumn>

            {diff.totsu && (
              <DiffColumn
                title={tp("totsuColumn")}
                flex={1}
                tp={tp}
                ajanTasalla={totsuEiMuutoksia(diff.totsu)}
              >
                <AikaleimatSection tp={tp} aikaleimat={diff.totsu.aikaleimat} />
                <DiffKohdeSection
                  title={tp("tutkinnonOsat")}
                  kohde={diff.totsu.tutkinnonOsat}
                  loc={loc}
                />
                <MetatiedotSection
                  tp={tp}
                  title={tp("metatiedot")}
                  rows={[
                    { label: tp("metaTotsuNimi"), muutos: diff.totsu.nimi },
                    {
                      label: tp("metaVoimassaoloLoppuu"),
                      muutos: diff.totsu.voimassaoloLoppuu,
                    },
                  ]}
                />
              </DiffColumn>
            )}
          </Stack>
        ) : null}

        {helperEnabled && (
          <Card variant="outlined" sx={{ mt: 3, borderStyle: "dashed", borderColor: "error.main" }}>
            <CardContent>
              <Typography variant="h4" display="block">
                Kehittäjän apuväline · simuloi palvelimen diff-viestiä
              </Typography>
              <Typography variant="body" display="block" sx={{ mt: 0.5, mb: 2 }}>
                Korvaa palvelinhaku valmiilla skenaariolla, jotta kaikki diff- ja virhetapaukset voi
                testata. {onTotsu ? "Valitse tutkinto- ja TOTSU-sarakkeille erikseen. " : ""}
                Oletus on "Ei muutoksia". Simuloidussa tilassa vahvistus ei kirjoita palvelimelle.
              </Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  select
                  size="small"
                  fullWidth
                  label={onTotsu ? "Tutkinto (vasen sarake)" : "Skenaario"}
                  value={tutkintoScenario}
                  onChange={(e) => setTutkintoScenario(e.target.value)}
                >
                  {TUTKINTO_SKENAARIOT.map((s) => (
                    <MenuItem key={s.id} value={s.id}>
                      {s.label}
                    </MenuItem>
                  ))}
                </TextField>
                {onTotsu && (
                  <TextField
                    select
                    size="small"
                    fullWidth
                    label="TOTSU (oikea sarake)"
                    value={totsuScenario}
                    onChange={(e) => setTotsuScenario(e.target.value)}
                  >
                    {TOTSU_SKENAARIOT.map((s) => (
                      <MenuItem key={s.id} value={s.id}>
                        {s.label}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              </Stack>
            </CardContent>
          </Card>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={applying}>
          {tp("cancel")}
        </Button>
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={applying || loading || loadError || !!diff?.virhe || noChanges}
        >
          {applying ? <CircularProgress size={20} /> : tp("confirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

type Tp = (key: string, values?: Record<string, unknown>) => string;
type Loc = (s: LocalizedString | null | undefined) => string;

/** Muotoile epoch ms muotoon `pp.kk.vvvv hh.mm`; null/virheellinen → null. */
function formatEpochPvmAika(epochMs: number | null | undefined): string | null {
  if (epochMs == null || !Number.isFinite(epochMs)) return null;
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

/** Lähdeversion vanha → uusi aikaleimat (epoch ms). */
function AikaleimatSection({ tp, aikaleimat }: { tp: Tp; aikaleimat: PaivitysDiffAikaleimat }) {
  const vanha = formatEpochPvmAika(aikaleimat.vanha) ?? tp("aikaleimaEiTiedossa");
  const uusi = formatEpochPvmAika(aikaleimat.uusi) ?? tp("aikaleimaEiTiedossa");
  // "Uusi" näytetään vain jos lähdeversio on eri kuin nykyinen.
  const naytaUusi = aikaleimat.uusi != null && aikaleimat.uusi !== aikaleimat.vanha;
  return (
    <Box>
      <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
        {tp("aikaleimatOtsikko")}
      </Typography>
      <Stack spacing={0.25}>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {tp("aikaleimaVanha")}: {vanha}
        </Typography>
        {naytaUusi && (
          <Typography variant="body2">
            {tp("aikaleimaUusi")}: {uusi}
          </Typography>
        )}
      </Stack>
      <Divider sx={{ mt: 1.5 }} />
    </Box>
  );
}

/** Yhden kohdetyypin (osaamisalat/osat/nimikkeet) lisätyt + poistetut rivit. */
function DiffKohdeSection({
  title,
  kohde,
  loc,
}: {
  title: string;
  kohde: PaivitysDiffKohde;
  loc: Loc;
}) {
  if (kohde.lisatyt.length === 0 && kohde.poistetut.length === 0) return null;
  return (
    <Box>
      <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
        {title}
      </Typography>
      <Stack spacing={0.25}>
        {kohde.lisatyt.map((rivi) => (
          <Stack key={`+${rivi.koodi}`} direction="row" spacing={1} alignItems="center">
            <AddIcon fontSize="small" sx={{ color: "success.main" }} />
            <Typography variant="body2" sx={{ color: "success.main" }}>
              {loc(rivi.nimi)}
              <Typography
                component="span"
                variant="caption"
                sx={{ color: "text.secondary", ml: 0.75 }}
              >
                ({rivi.koodi})
              </Typography>
            </Typography>
          </Stack>
        ))}
        {kohde.poistetut.map((rivi) => (
          <Stack key={`-${rivi.koodi}`} direction="row" spacing={1} alignItems="center">
            <RemoveIcon fontSize="small" sx={{ color: "error.main" }} />
            <Typography
              variant="body2"
              sx={{ color: "error.main", textDecoration: "line-through" }}
            >
              {loc(rivi.nimi)}
              <Typography
                component="span"
                variant="caption"
                sx={{ color: "text.secondary", ml: 0.75 }}
              >
                ({rivi.koodi})
              </Typography>
            </Typography>
          </Stack>
        ))}
      </Stack>
      <Divider sx={{ mt: 1.5 }} />
    </Box>
  );
}

/** Onko perusteen (vasemman sarakkeen) puolella mitään muutosta. */
function perusteEiMuutoksia(diff: TutkintoPaivitysDiff): boolean {
  const tyhja = (k: PaivitysDiffKohde) => k.lisatyt.length === 0 && k.poistetut.length === 0;
  return (
    tyhja(diff.osaamisalat) &&
    tyhja(diff.tutkinnonOsat) &&
    tyhja(diff.tutkintonimikkeet) &&
    diff.metatiedot.nimi == null &&
    diff.metatiedot.diaarinumero == null &&
    diff.metatiedot.voimassaoloLoppuu == null
  );
}

/** Onko TOTSU-sarakkeen puolella mitään muutosta. */
function totsuEiMuutoksia(totsu: NonNullable<TutkintoPaivitysDiff["totsu"]>): boolean {
  return (
    totsu.tutkinnonOsat.lisatyt.length === 0 &&
    totsu.tutkinnonOsat.poistetut.length === 0 &&
    totsu.nimi == null &&
    totsu.voimassaoloLoppuu == null
  );
}

/** Sarakekohtainen tila: "Ajan tasalla" (ei muutoksia) tai "Muutoksia". */
function SarakeTilaChip({ tp, ajanTasalla }: { tp: Tp; ajanTasalla: boolean }) {
  return ajanTasalla ? (
    <Chip
      size="small"
      color="success"
      variant="outlined"
      icon={<CheckCircleOutlineIcon />}
      label={tp("columnAjanTasalla")}
    />
  ) : (
    <Chip size="small" color="warning" label={tp("columnMuutoksia")} />
  );
}

/** Yksi pystysarake (tutkinto tai TOTSU) reunustetussa laatikossa. */
function DiffColumn({
  title,
  flex,
  tp,
  ajanTasalla,
  children,
}: {
  title: string;
  flex: number;
  tp: Tp;
  ajanTasalla: boolean;
  children: ReactNode;
}) {
  return (
    <Box
      sx={{
        flex,
        minWidth: 0,
        p: 2,
        bgcolor: "background.paper",
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        alignItems="center"
        justifyContent="space-between"
        sx={{ mb: 1 }}
      >
        <Typography variant="overline" sx={{ color: "text.secondary" }}>
          {title}
        </Typography>
        <SarakeTilaChip tp={tp} ajanTasalla={ajanTasalla} />
      </Stack>
      <Stack spacing={2}>{children}</Stack>
    </Box>
  );
}

/** Metatietojen muutokset annetuista riveistä (tyhjät rivit ohitetaan). */
function MetatiedotSection({
  tp,
  title,
  rows: rivit,
}: {
  tp: Tp;
  title: string;
  rows: Array<{ label: string; muutos: PaivitysDiffMuutos | null }>;
}) {
  const rows = rivit.filter(
    (r): r is { label: string; muutos: PaivitysDiffMuutos } => r.muutos != null,
  );
  if (rows.length === 0) return null;

  const fmt = (v: string | null) => (v?.trim() ? v : tp("tyhjaArvo"));

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
        {title}
      </Typography>
      <Stack spacing={0.5}>
        {rows.map((row) => (
          <Box key={row.label}>
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
              {row.label}
            </Typography>
            <Typography variant="body2">
              {tp("ennenJalkeen", {
                ennen: fmt(row.muutos.ennen),
                jalkeen: fmt(row.muutos.jalkeen),
              })}
            </Typography>
          </Box>
        ))}
      </Stack>
    </Box>
  );
}
