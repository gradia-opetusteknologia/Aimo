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
 * Pääkäyttäjän tutkinnon (perusteen + TOTSU) luonti-wizard. Tutkinto on
 * kaksivaiheisen luonnin päätaso: (1) valitaan peruste ePerusteet-katalogista,
 * (2) valitaan valinnainen toteuttamissuunnitelma (TOTSU). Peruste ja TOTSU ovat
 * tutkintotason jaettua dataa eikä niitä voi enää vaihtaa luonnin jälkeen — vain
 * "Päivitä ePerusteista" muuttaa niitä. Profiilit lisätään erikseen tutkinnon
 * luonnin jälkeen.
 */

import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Link,
  List,
  ListItemButton,
  Radio,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from "@mui/material";
import type {
  Kieli,
  Koulutustyyppi,
  LocalizedString,
  TotsuKatalogiItem,
  TotsuKatalogiResponse,
  TutkintoKatalogiItem,
  TutkintoKatalogiResponse,
} from "@ostu/models";
import { resolveLocalizedString } from "@ostu/models";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { eperusteetWebPerusteUrl } from "~/admin/eperusteetWebUrls";
import { TutkintoTyyppiChip } from "~/admin/TutkintoTyyppiChip";
import { invokeServerFn } from "~/api/fetchUtils";
import {
  createTutkintoAdminFn,
  katalogiTutkinnotAdminFn,
  totsutAdminFn,
} from "~/api/serverFns/adminTutkinnot";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Kutsutaan onnistuneen luonnin jälkeen luodun tutkinnon id:llä. */
  onCreated: (tutkintoId: string) => void;
};

/**
 * Yhden ePerusteet-hakusivun koko. Lista ei ole rajattu yhteen sivuun: wizard
 * hakee kaikki sivut peräkkäin (ks. {@link MAX_SIVUT}), joten koko katalogi
 * näkyy. Isompi sivukoko vähentää kierroksia ja parantaa sumean nimihaun kattavuutta.
 */
const SIVUKOKO = 200;

/** Turvaraja sivutushaun kierroksille (estää ikilenkin, jos kokonaismäärä on virheellinen). */
const MAX_SIVUT = 10;

export default function DegreeWizard({ open, onClose, onCreated }: Props) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || "fi").slice(0, 2) as Kieli;
  const tp = useCallback(
    (key: string, values?: Record<string, unknown>) =>
      t(`admin.pages.tutkinnot.degreeWizard.${key}`, values),
    [t],
  );
  const loc = useCallback(
    (s: LocalizedString | null | undefined) => resolveLocalizedString(s, lang),
    [lang],
  );

  const [step, setStep] = useState(0);
  const [selectedPeruste, setSelectedPeruste] = useState<TutkintoKatalogiItem | null>(null);
  const [selectedTotsu, setSelectedTotsu] = useState<TotsuKatalogiItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Koko ePerusteet-katalogi haetaan KERRALLA dialogin auetessa (kaikki tyypit +
  // vanhentuneet). Suodatus (tyyppi, vanhentuneet, nimi/tunniste) tehdään tämän
  // jälkeen UI:ssa ilman uusia palvelinhakuja.
  const [katalogi, setKatalogi] = useState<TutkintoKatalogiItem[]>([]);
  const [katalogiLoading, setKatalogiLoading] = useState(false);
  const [katalogiError, setKatalogiError] = useState(false);

  // -- Alustus avattaessa -----------------------------------------------------
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setSelectedPeruste(null);
    setSelectedTotsu(null);
    setSaving(false);
    setError(null);

    let cancelled = false;
    setKatalogiLoading(true);
    setKatalogiError(false);
    void (async () => {
      try {
        // Yksi pyyntö: palvelin palauttaa koko katalogin (välimuistitettuna, 1 h).
        // Suodatus (tyyppi, vanhentuneet, nimi/tunniste) tehdään UI:ssa.
        const res = await invokeServerFn(katalogiTutkinnotAdminFn, {
          data: JSON.stringify({ koko: true }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { result } = (await res.json()) as { result: TutkintoKatalogiResponse };
        if (!cancelled) setKatalogi(result.items);
      } catch {
        if (!cancelled) setKatalogiError(true);
      } finally {
        if (!cancelled) setKatalogiLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleSave = async () => {
    if (!selectedPeruste) return;
    setSaving(true);
    setError(null);
    try {
      const res = await invokeServerFn(createTutkintoAdminFn, {
        data: JSON.stringify({
          perusteId: selectedPeruste.id,
          totsuId: selectedTotsu?.id ?? null,
        }),
      });
      if (res.ok) {
        const { id } = (await res.json()) as { id: string };
        onCreated(id);
        return;
      }
      if (res.status === 422) {
        const { formError } = (await res.json()) as { formError?: string };
        setError(formError ?? tp("saveError"));
        return;
      }
      setError(tp("saveError"));
    } catch {
      setError(tp("saveError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="md"
      fullWidth
      slotProps={{ paper: { sx: { height: "min(82vh, 760px)" } } }}
    >
      <DialogTitle>{tp("title")}</DialogTitle>
      <DialogContent dividers sx={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <Stepper activeStep={step} sx={{ mb: 3 }}>
          <Step>
            <StepLabel>{tp("stepPeruste")}</StepLabel>
          </Step>
          <Step>
            <StepLabel>{tp("stepTotsu")}</StepLabel>
          </Step>
        </Stepper>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {step === 0 ? (
          <PerusteStep
            tp={tp}
            loc={loc}
            lang={lang}
            katalogi={katalogi}
            loading={katalogiLoading}
            error={katalogiError}
            selected={selectedPeruste}
            onSelect={(p) => {
              setSelectedPeruste(p);
              // TOTSU on perustekohtainen; nollaa valinta jos peruste vaihtuu.
              setSelectedTotsu(null);
            }}
          />
        ) : (
          <TotsuStep
            tp={tp}
            loc={loc}
            perusteId={selectedPeruste?.id ?? ""}
            selected={selectedTotsu}
            onSelect={setSelectedTotsu}
          />
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={saving}>
          {tp("cancel")}
        </Button>
        <Box sx={{ flex: 1 }} />
        {step > 0 && (
          <Button onClick={() => setStep(0)} disabled={saving}>
            {tp("back")}
          </Button>
        )}
        {step === 0 ? (
          <Button variant="contained" onClick={() => setStep(1)} disabled={!selectedPeruste}>
            {tp("next")}
          </Button>
        ) : (
          <Button variant="contained" onClick={handleSave} disabled={!selectedPeruste || saving}>
            {saving ? <CircularProgress size={20} /> : tp("save")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

type Tp = (key: string, values?: Record<string, unknown>) => string;
type Loc = (s: LocalizedString | null | undefined) => string;

const KOULUTUSTYYPIT: readonly Koulutustyyppi[] = [
  "perustutkinto",
  "ammattitutkinto",
  "erikoisammattitutkinto",
];

/** Muotoile epoch-ms muotoon `pp.kk.vvvv`. Tyhjä jos arvo puuttuu. */
function formatPvm(epochMs: number | null | undefined): string {
  if (epochMs == null || !Number.isFinite(epochMs)) return "";
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** Vaihe 1: perusteen valinta ePerusteet-katalogista. */
function PerusteStep({
  tp,
  loc,
  lang,
  katalogi,
  loading,
  error,
  selected,
  onSelect,
}: {
  tp: Tp;
  loc: Loc;
  lang: Kieli;
  /** Koko katalogi (haettu kerralla parentissa); suodatus tehdään UI:ssa. */
  katalogi: TutkintoKatalogiItem[];
  loading: boolean;
  error: boolean;
  selected: TutkintoKatalogiItem | null;
  onSelect: (p: TutkintoKatalogiItem) => void;
}) {
  const { t } = useTranslation();
  const tyyppiLabel = (ty: Koulutustyyppi) => t(`admin.pages.tutkinnot.tyyppi.${ty}`);
  const [haku, setHaku] = useState("");
  // Kaikki tutkintotyypit oletuksena päällä. Jos käyttäjä poistaa kaikki rastit,
  // lista jää tyhjäksi (ks. suodatus alla).
  const [tyypit, setTyypit] = useState<Set<Koulutustyyppi>>(() => new Set(KOULUTUSTYYPIT));
  const [naytaVanhentuneet, setNaytaVanhentuneet] = useState(false);
  const [naytaLisatyt, setNaytaLisatyt] = useState(false);

  // Suodatus tehdään kokonaan UI:ssa kerralla haetusta katalogista — valinnat
  // (tyyppi, vanhentuneet, jo lisätyt, nimi/tunniste) eivät laukaise palvelinhakua.
  const naytettavat = useMemo(() => {
    const q = haku.trim().toLowerCase();
    return katalogi.filter((item) => {
      // Jo konfiguraatioon lisätyt piilotetaan ellei rasti päällä.
      if (!naytaLisatyt && item.joLisatty) return false;
      // Vanhentuneet (vanhentunut/poistunut) piilotetaan ellei rasti päällä.
      if (!naytaVanhentuneet && item.tila !== "aktiivinen") return false;
      // Tyyppisuodatin: ei yhtään valintaa = tyhjä lista; muuten vain valitut tyypit.
      if (tyypit.size === 0) return false;
      if (item.koulutustyyppi == null || !tyypit.has(item.koulutustyyppi)) return false;
      // Haku nimellä (mikä tahansa kieli) tai tunnisteella (diaarinumero).
      if (q) {
        const kentat = [item.nimi?.fi, item.nimi?.sv, item.nimi?.en, item.diaarinumero];
        if (!kentat.some((n) => typeof n === "string" && n.toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });
  }, [katalogi, haku, tyypit, naytaVanhentuneet, naytaLisatyt]);

  const toggleTyyppi = (ty: Koulutustyyppi) =>
    setTyypit((prev) => {
      const next = new Set(prev);
      if (next.has(ty)) next.delete(ty);
      else next.add(ty);
      return next;
    });

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Typography variant="h4" component="h3" sx={{ fontSize: 18 }}>
        {tp("perusteTitle")}
      </Typography>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {tp("perusteHelp")}
      </Typography>
      <TextField
        label={tp("search")}
        value={haku}
        onChange={(e) => setHaku(e.target.value)}
        size="small"
        fullWidth
      />
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        {KOULUTUSTYYPIT.map((ty) => (
          <FormControlLabel
            key={ty}
            control={
              <Checkbox size="small" checked={tyypit.has(ty)} onChange={() => toggleTyyppi(ty)} />
            }
            label={tyyppiLabel(ty)}
            slotProps={{ typography: { variant: "body2" } }}
          />
        ))}
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={naytaVanhentuneet}
              onChange={(e) => setNaytaVanhentuneet(e.target.checked)}
            />
          }
          label={tp("showExpired")}
          slotProps={{ typography: { variant: "body2" } }}
        />
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={naytaLisatyt}
              onChange={(e) => setNaytaLisatyt(e.target.checked)}
            />
          }
          label={tp("showAdded")}
          slotProps={{ typography: { variant: "body2" } }}
        />
      </Stack>

      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {error ? (
          <Alert severity="error" variant="outlined">
            {tp("loadError")}
          </Alert>
        ) : loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
            <CircularProgress size={28} />
          </Box>
        ) : naytettavat.length === 0 ? (
          <Typography variant="body2" sx={{ color: "text.secondary", py: 2, textAlign: "center" }}>
            {tp("catalogueEmpty")}
          </Typography>
        ) : (
          <List dense disablePadding>
            {naytettavat.map((item) => (
              <ListItemButton
                key={item.id}
                selected={selected?.id === item.id}
                disabled={item.joLisatty}
                onClick={() => onSelect(item)}
                sx={{ alignItems: "flex-start", gap: 1 }}
              >
                <Radio
                  checked={selected?.id === item.id}
                  disabled={item.joLisatty}
                  size="small"
                  sx={{ mt: -0.5 }}
                />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography sx={{ fontWeight: 500 }}>{loc(item.nimi)}</Typography>
                    <TutkintoTyyppiChip koulutustyyppi={item.koulutustyyppi} />
                    {item.joLisatty && (
                      <Typography variant="caption" sx={{ color: "info.main" }}>
                        {tp("joLisatty")}
                      </Typography>
                    )}
                  </Stack>
                  <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
                    {item.diaarinumero ?? "—"}
                    {" · "}
                    {tp("voimassaVali", {
                      alku: formatPvm(item.voimassaoloAlkaa),
                      loppu: formatPvm(item.voimassaoloLoppuu),
                    })}
                  </Typography>
                </Box>
                <Link
                  href={eperusteetWebPerusteUrl(item.id, lang)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  sx={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}
                  aria-label={tp("avaaEperusteet")}
                >
                  <OpenInNewIcon fontSize="small" />
                </Link>
              </ListItemButton>
            ))}
          </List>
        )}
      </Box>
    </Stack>
  );
}

/** Vaihe 2: valinnaisen TOTSUn valinta. */
function TotsuStep({
  tp,
  loc,
  perusteId,
  selected,
  onSelect,
}: {
  tp: Tp;
  loc: Loc;
  perusteId: string;
  selected: TotsuKatalogiItem | null;
  onSelect: (t: TotsuKatalogiItem | null) => void;
}) {
  const [haku, setHaku] = useState("");
  const [items, setItems] = useState<TotsuKatalogiItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  // Välimuisti hakuavaimittain (perusteId + haku): tyhjennys/toistuva haku ei
  // tee uutta ePerusteet-AMOSAA-hakua dialogin aikana.
  const cacheRef = useRef<Map<string, TotsuKatalogiItem[]>>(new Map());

  useEffect(() => {
    if (!perusteId) return;
    const key = `${perusteId}|${haku.trim().toLowerCase()}`;
    const cached = cacheRef.current.get(key);
    if (cached) {
      setItems(cached);
      setLoading(false);
      setError(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(false);
      void (async () => {
        try {
          // Haetaan kaikki TOTSU-sivut peräkkäin: lista ei ole rajattu yhteen sivuun.
          const kaikki: TotsuKatalogiItem[] = [];
          for (let sivu = 0; sivu < MAX_SIVUT && !cancelled; sivu++) {
            const res = await invokeServerFn(totsutAdminFn, {
              data: JSON.stringify({
                perusteId,
                nimi: haku.trim() || undefined,
                sivu,
                sivukoko: SIVUKOKO,
              }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const { result } = (await res.json()) as { result: TotsuKatalogiResponse };
            kaikki.push(...result.items);
            const haettu = (sivu + 1) * (result.sivukoko || SIVUKOKO);
            if (result.items.length === 0 || haettu >= result.kokonaismaara) break;
          }
          if (!cancelled) {
            cacheRef.current.set(key, kaikki);
            setItems(kaikki);
          }
        } catch {
          if (!cancelled) setError(true);
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [perusteId, haku]);

  return (
    <Stack spacing={2} sx={{ flex: 1, minHeight: 0 }}>
      <Typography variant="h4" component="h3" sx={{ fontSize: 18 }}>
        {tp("totsuTitle")}
      </Typography>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {tp("totsuHelp")}
      </Typography>
      <TextField
        label={tp("totsuSearch")}
        value={haku}
        onChange={(e) => setHaku(e.target.value)}
        size="small"
        fullWidth
      />

      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {error ? (
          <Alert severity="error" variant="outlined">
            {tp("loadError")}
          </Alert>
        ) : (
          <List dense disablePadding>
            <ListItemButton selected={selected === null} onClick={() => onSelect(null)}>
              <Radio checked={selected === null} size="small" sx={{ mr: 1 }} />
              <Typography>{tp("totsuNone")}</Typography>
            </ListItemButton>
            {loading ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
                <CircularProgress size={28} />
              </Box>
            ) : items.length === 0 ? (
              <Typography
                variant="body2"
                sx={{ color: "text.secondary", py: 2, textAlign: "center" }}
              >
                {tp("totsuEmpty")}
              </Typography>
            ) : (
              items.map((item) => (
                <ListItemButton
                  key={item.id}
                  selected={selected?.id === item.id}
                  onClick={() => onSelect(item)}
                  sx={{ alignItems: "flex-start", gap: 1 }}
                >
                  <Radio checked={selected?.id === item.id} size="small" sx={{ mt: -0.5 }} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 500 }}>{loc(item.nimi)}</Typography>
                    {item.organisaatio && (
                      <Typography
                        variant="caption"
                        sx={{ color: "text.secondary", display: "block" }}
                      >
                        {item.organisaatio}
                      </Typography>
                    )}
                  </Box>
                </ListItemButton>
              ))
            )}
          </List>
        )}
      </Box>
    </Stack>
  );
}
