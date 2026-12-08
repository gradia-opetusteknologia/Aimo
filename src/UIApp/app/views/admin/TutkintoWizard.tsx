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
 * Pääkäyttäjän profiilin lisäys-/muokkaus-wizard. Profiili kuuluu
 * olemassa olevan tutkinnon (perusteen) alle; peruste ja TOTSU ovat tutkinnon
 * tasolla eikä niitä valita tässä. Kolmivaiheinen: (1) profiilin nimi (kysytään
 * ensimmäisenä), (2) osaamisalat + tutkintonimikkeet, (3) tutkinnon osat
 * ryhmiteltynä. Profiili = nimi + valinnat.
 */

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
  FormGroup,
  MenuItem,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from "@mui/material";
import type {
  AdminTutkintonimike,
  Kieli,
  LocalizedString,
  ProfiiliDetail,
  ProfiiliSave,
  TutkinnonOsaRyhma,
} from "@ostu/models";
import { MAX_PROFIILI_NIMI_PITUUS, resolveLocalizedString } from "@ostu/models";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeServerFn } from "~/api/fetchUtils";
import {
  createProfiiliAdminFn,
  getProfiiliAdminFn,
  getTutkintoPohjaAdminFn,
  updateProfiiliAdminFn,
} from "~/api/serverFns/adminTutkinnot";

export type WizardMode = "create" | "edit" | "clone";

type Props = {
  open: boolean;
  mode: WizardMode;
  /**
   * Muokkauksessa muokattavan profiilin id; kloonauksessa lähdeprofiilin id
   * (jonka asetukset esitäytetään uudelle profiilille); luonnissa null.
   */
  editProfiiliId: number | null;
  /**
   * Luonnissa tutkinnon (perusteen) id, jonka alle profiili luodaan. Peruste ja
   * TOTSU tulevat tutkinnon tasolta. Muokkauksessa `null` (peruste johdetaan
   * profiilista).
   */
  tutkintoId: string | null;
  onClose: () => void;
  onSaved: (detail: ProfiiliDetail) => void;
};

type ShowFilter = "kaikki" | "kaytossa" | "pois";

/** Kloonatun profiilin nimisuffiksi kielittäin (vrt. palvelimen kloonaus). */
const KOPIO_SUFFIX: Record<Kieli, string> = { fi: "(kopio)", sv: "(kopia)", en: "(copy)" };

/** Lisää kloonaussuffiksi jokaiseen ei-tyhjään kielikohtaiseen nimeen. */
function appendKopio(nimi: LocalizedString): LocalizedString {
  const out: LocalizedString = {};
  for (const k of ["fi", "sv", "en"] as const) {
    const v = nimi[k];
    if (v) out[k] = `${v} ${KOPIO_SUFFIX[k]}`;
  }
  return out;
}

export default function TutkintoWizard({
  open,
  mode,
  editProfiiliId,
  tutkintoId,
  onClose,
  onSaved,
}: Props) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || "fi").slice(0, 2) as Kieli;
  const tp = useCallback(
    (key: string, values?: Record<string, unknown>) =>
      t(`admin.pages.tutkinnot.wizard.${key}`, values),
    [t],
  );
  const loc = useCallback(
    (s: LocalizedString | null | undefined) => resolveLocalizedString(s, lang),
    [lang],
  );

  const [step, setStep] = useState(0);
  const [detail, setDetail] = useState<ProfiiliDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Valinnat (yksi totuuslähde; säilytetään vaiheiden yli).
  const [selectedOsaamisalat, setSelectedOsaamisalat] = useState<Set<string>>(new Set());
  const [selectedTutkintonimikkeet, setSelectedTutkintonimikkeet] = useState<Set<string>>(
    new Set(),
  );
  const [kaytossa, setKaytossa] = useState<Set<string>>(new Set());
  const [profiilinNimi, setProfiilinNimi] = useState<LocalizedString>({});

  const [showFilter, setShowFilter] = useState<ShowFilter>("kaikki");

  const isEdit = mode === "edit";

  /** Lue valinnat talletetusta/esikatsellusta detailista. */
  const applySelectionsFromDetail = useCallback((d: ProfiiliDetail) => {
    setSelectedOsaamisalat(
      new Set(d.osaamisalat.filter((o) => o.kaytossa).map((o) => o.koodiArvo)),
    );
    const inUse = new Set<string>();
    for (const g of d.ryhmat) {
      for (const osa of g.osat) if (osa.kaytossa) inUse.add(osa.koodiArvo);
    }
    setKaytossa(inUse);
    setSelectedTutkintonimikkeet(
      new Set(d.tutkintonimikkeet.filter((tn) => tn.kaytossa).map((tn) => tn.id)),
    );
    setProfiilinNimi(d.profiilinNimi);
  }, []);

  /** Muokkaus: lue talletettu profiili. */
  const loadDetail = useCallback(
    async (profiiliId: number) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await invokeServerFn(getProfiiliAdminFn, {
          data: JSON.stringify({ profiiliId }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { detail: d } = (await res.json()) as { detail: ProfiiliDetail };
        setDetail(d);
        applySelectionsFromDetail(d);
      } catch {
        setDetailError(tp("loadError"));
      } finally {
        setDetailLoading(false);
      }
    },
    [applySelectionsFromDetail, tp],
  );

  /**
   * Kloonaus: lue lähdeprofiili ja esitäytä uusi profiili samoilla valinnoilla.
   * `profiiliId` nollataan, jotta tallennus luo uuden profiilin (ei ylikirjoita
   * lähdettä), ja nimeen lisätään kloonaussuffiksi. Mitään ei tallenneta ennen
   * kuin käyttäjä hyväksyy wizardin.
   */
  const loadClone = useCallback(
    async (sourceProfiiliId: number) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await invokeServerFn(getProfiiliAdminFn, {
          data: JSON.stringify({ profiiliId: sourceProfiiliId }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { detail: d } = (await res.json()) as { detail: ProfiiliDetail };
        const seed: ProfiiliDetail = { ...d, profiiliId: null };
        setDetail(seed);
        applySelectionsFromDetail(seed);
        setProfiilinNimi(appendKopio(d.profiilinNimi));
      } catch {
        setDetailError(tp("loadError"));
      } finally {
        setDetailLoading(false);
      }
    },
    [applySelectionsFromDetail, tp],
  );

  /** Luonti: hae profiilin pohja tutkinnon tallennetusta datasta (kaikki käytössä). */
  const loadPohja = useCallback(
    async (id: string) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await invokeServerFn(getTutkintoPohjaAdminFn, {
          data: JSON.stringify({ tutkintoId: id }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { detail: d } = (await res.json()) as { detail: ProfiiliDetail };
        setDetail(d);
        // Kaikki osaamisalat/osat/nimikkeet oletuksena käyttöön; nimi tyhjäksi.
        setSelectedOsaamisalat(new Set(d.osaamisalat.map((o) => o.koodiArvo)));
        const inUse = new Set<string>();
        for (const g of d.ryhmat) {
          for (const osa of g.osat) inUse.add(osa.koodiArvo);
        }
        setKaytossa(inUse);
        setSelectedTutkintonimikkeet(new Set(d.tutkintonimikkeet.map((tn) => tn.id)));
        setProfiilinNimi({});
      } catch {
        setDetailError(tp("loadError"));
      } finally {
        setDetailLoading(false);
      }
    },
    [tp],
  );

  // -- Alustus avattaessa -----------------------------------------------------
  // biome-ignore lint/correctness/useExhaustiveDependencies: alustetaan vain kun dialogi avataan / kohde vaihtuu.
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setDetail(null);
    setDetailError(null);
    setSelectedOsaamisalat(new Set());
    setSelectedTutkintonimikkeet(new Set());
    setKaytossa(new Set());
    setProfiilinNimi({});
    setShowFilter("kaikki");
    if (mode === "edit" && editProfiiliId != null) {
      void loadDetail(editProfiiliId);
    } else if (mode === "clone" && editProfiiliId != null) {
      void loadClone(editProfiiliId);
    } else if (tutkintoId != null) {
      void loadPohja(tutkintoId);
    }
  }, [open, editProfiiliId, tutkintoId, mode]);

  // -- Valintamuokkaimet ------------------------------------------------------
  const toggleOsaamisala = (koodi: string) => {
    const poistetaan = selectedOsaamisalat.has(koodi);
    const nextSelected = (() => {
      const next = new Set(selectedOsaamisalat);
      if (next.has(koodi)) next.delete(koodi);
      else next.add(koodi);
      return next;
    })();
    setSelectedOsaamisalat(nextSelected);
    if (!detail) return;
    setKaytossa((prev) => {
      const next = new Set(prev);
      for (const g of detail.ryhmat) {
        if (g.osaamisalaKoodi !== koodi) continue;
        for (const osa of g.osat) {
          if (!poistetaan) {
            next.add(osa.koodiArvo);
            continue;
          }
          // Älä poista jaettua osaa, jos se näkyy vielä muussa ryhmässä: toisessa
          // valitussa osaamisalassa (esim. Ammatillinen kohtaaminen) tai
          // valinnaisissa (esim. toisen osaamisalan pakollinen osa).
          const kuuluuMuuhunNakyvaan = detail.ryhmat.some(
            (muu) =>
              muu !== g &&
              naytaOsaamisalaRyhma(muu, nextSelected) &&
              muu.osat.some((o) => o.koodiArvo === osa.koodiArvo),
          );
          if (!kuuluuMuuhunNakyvaan) next.delete(osa.koodiArvo);
        }
      }
      return next;
    });
  };

  const toggleOsa = (koodi: string) => {
    setKaytossa((prev) => {
      const next = new Set(prev);
      if (next.has(koodi)) next.delete(koodi);
      else next.add(koodi);
      return next;
    });
  };

  const toggleTutkintonimike = (id: string) => {
    setSelectedTutkintonimikkeet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const setGroupKaytossa = (ryhma: TutkinnonOsaRyhma, value: boolean) => {
    setKaytossa((prev) => {
      const next = new Set(prev);
      for (const osa of ryhma.osat) {
        if (value) {
          next.add(osa.koodiArvo);
          continue;
        }
        // Älä poista jaettua osaa, jos se kuuluu vielä toiseen näkyvään ryhmään.
        const kuuluuMuuhun = detail?.ryhmat.some(
          (muu) =>
            muu !== ryhma &&
            naytaOsaamisalaRyhma(muu, selectedOsaamisalat) &&
            muu.osat.some((o) => o.koodiArvo === osa.koodiArvo),
        );
        if (!kuuluuMuuhun) next.delete(osa.koodiArvo);
      }
      return next;
    });
  };

  // -- Navigointi -------------------------------------------------------------
  // Vaiheet: 0 Profiilin nimi, 1 Osaamisalat + nimikkeet, 2 Tutkinnon osat.
  const LAST_STEP = 2;
  // Suomenkielinen nimi on pakollinen; muut kielet ovat vapaaehtoisia ja
  // puuttuessaan opiskelijalle näytetään suomenkielinen nimi.
  const nimiAnnettu = (profiilinNimi.fi ?? "").trim().length > 0;

  const handleNext = () => {
    if (step === 0 && !nimiAnnettu) {
      setDetailError(tp("profiilinNimiFiRequired"));
      return;
    }
    setDetailError(null);
    if (step < LAST_STEP) setStep(step + 1);
  };

  const canSave = Boolean(detail) && nimiAnnettu && !saving && !detailLoading;

  const handleSave = async () => {
    if (!detail) return;
    if (!nimiAnnettu) {
      setStep(0);
      setDetailError(tp("profiilinNimiFiRequired"));
      return;
    }
    setSaving(true);
    try {
      const payload: ProfiiliSave = {
        id: detail.id,
        profiiliId: isEdit ? detail.profiiliId : null,
        profiilinNimi: {
          fi: (profiilinNimi.fi ?? "").trim(),
          sv: profiilinNimi.sv?.trim() || undefined,
          en: profiilinNimi.en?.trim() || undefined,
        },
        osaamisalaKoodit: Array.from(selectedOsaamisalat),
        kaytossaOsaKoodit: kaytossaOsaKooditForSave(detail.ryhmat, kaytossa, selectedOsaamisalat),
        tutkintonimikkeet: detail.tutkintonimikkeet
          .filter((tn) => selectedTutkintonimikkeet.has(tn.id))
          .map((tn) => ({
            tutkintonimikeArvo: tn.tutkintonimikeArvo,
            osaamisalaKoodi: tn.osaamisalaKoodi,
          })),
      };
      const fn = isEdit ? updateProfiiliAdminFn : createProfiiliAdminFn;
      const res = await invokeServerFn(fn, { data: JSON.stringify(payload) });
      if (res.ok) {
        const { detail: saved } = (await res.json()) as { detail: ProfiiliDetail };
        onSaved(saved);
        return;
      }
      if (res.status === 422) {
        const { formError } = (await res.json()) as { formError?: string };
        setDetailError(formError ?? tp("saveError"));
        return;
      }
      setDetailError(tp("saveError"));
    } catch {
      setDetailError(tp("saveError"));
    } finally {
      setSaving(false);
    }
  };

  const title = isEdit ? tp("editTitle") : tp("createTitle");

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="md"
      fullWidth
      scroll="paper"
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent dividers>
        <Stepper activeStep={step} sx={{ mb: 3 }}>
          <Step>
            <StepLabel>{tp("stepNimi")}</StepLabel>
          </Step>
          <Step>
            <StepLabel>{tp("step2")}</StepLabel>
          </Step>
          <Step>
            <StepLabel>{tp("step4")}</StepLabel>
          </Step>
        </Stepper>

        {detailError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {detailError}
          </Alert>
        )}

        {detailLoading && !detail ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <CircularProgress size={28} />
          </Box>
        ) : (
          <>
            {step === 0 && (
              <StepNimi
                tp={tp}
                detail={detail}
                loc={loc}
                profiilinNimi={profiilinNimi}
                setProfiilinNimi={setProfiilinNimi}
              />
            )}
            {step === 1 && (
              <StepOsaamisala
                tp={tp}
                loc={loc}
                detail={detail}
                selectedOsaamisalat={selectedOsaamisalat}
                toggleOsaamisala={toggleOsaamisala}
                selectedTutkintonimikkeet={selectedTutkintonimikkeet}
                toggleTutkintonimike={toggleTutkintonimike}
              />
            )}
            {step === 2 && (
              <StepOsat
                tp={tp}
                loc={loc}
                detail={detail}
                selectedOsaamisalat={selectedOsaamisalat}
                kaytossa={kaytossa}
                toggleOsa={toggleOsa}
                setGroupKaytossa={setGroupKaytossa}
                showFilter={showFilter}
                setShowFilter={setShowFilter}
              />
            )}
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={saving}>
          {tp("cancel")}
        </Button>
        <Box sx={{ flex: 1 }} />
        {step > 0 && (
          <Button onClick={() => setStep(step - 1)} disabled={saving}>
            {tp("back")}
          </Button>
        )}
        {step < LAST_STEP ? (
          <Button variant="contained" onClick={handleNext} disabled={detailLoading || !detail}>
            {tp("next")}
          </Button>
        ) : (
          <Button variant="contained" onClick={handleSave} disabled={!canSave}>
            {saving ? <CircularProgress size={20} /> : tp("save")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

type Tp = (key: string, values?: Record<string, unknown>) => string;
type Loc = (s: LocalizedString | null | undefined) => string;

/** Näytetäänkö osaamisalakohtainen ryhmä valittujen osaamisalojen perusteella. */
function naytaOsaamisalaRyhma(ryhma: TutkinnonOsaRyhma, selectedOsaamisalat: Set<string>): boolean {
  if (ryhma.pakollisuus !== "osaamisala_pakollinen" || !ryhma.osaamisalaKoodi) return true;
  return selectedOsaamisalat.has(ryhma.osaamisalaKoodi);
}

/** Poistaa valitsematta jääneisiin osaamisaloihin kuuluvat osat tallennuksesta.
 * Jaettu osa (sama koodi useassa oa-ryhmässä) säilytetään, jos se esiintyy
 * vähintään yhdessä valitussa osaamisalassa. */
function kaytossaOsaKooditForSave(
  ryhmat: TutkinnonOsaRyhma[],
  kaytossa: Set<string>,
  selectedOsaamisalat: Set<string>,
): string[] {
  const nakyvat = new Set<string>();
  const kaikissaRyhmissa = new Set<string>();
  for (const g of ryhmat) {
    for (const osa of g.osat) {
      kaikissaRyhmissa.add(osa.koodiArvo);
      if (naytaOsaamisalaRyhma(g, selectedOsaamisalat)) nakyvat.add(osa.koodiArvo);
    }
  }
  return Array.from(kaytossa).filter((k) => !kaikissaRyhmissa.has(k) || nakyvat.has(k));
}

/**
 * Vaihe 1: profiilin nimi (kysytään ensimmäisenä). Nimi annetaan kielittäin:
 * suomi on pakollinen ja toimii oletuksena, ruotsi ja englanti ovat
 * vapaaehtoisia käännöksiä.
 */
function StepNimi({
  tp,
  detail,
  loc,
  profiilinNimi,
  setProfiilinNimi,
}: {
  tp: Tp;
  detail: ProfiiliDetail | null;
  loc: Loc;
  profiilinNimi: LocalizedString;
  setProfiilinNimi: (v: LocalizedString) => void;
}) {
  const setKieli = (kieli: Kieli, arvo: string) =>
    setProfiilinNimi({ ...profiilinNimi, [kieli]: arvo });
  return (
    <Stack spacing={2}>
      <Typography variant="h4" component="h3" sx={{ fontSize: 18 }}>
        {tp("profiilinNimiTitle")}
      </Typography>
      {detail && (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {tp("profiilinTutkinto", { nimi: loc(detail.nimi) })}
        </Typography>
      )}
      <TextField
        label={tp("profiilinNimiLabelFi")}
        value={profiilinNimi.fi ?? ""}
        onChange={(e) => setKieli("fi", e.target.value)}
        size="small"
        fullWidth
        required
        autoFocus
        slotProps={{ htmlInput: { maxLength: MAX_PROFIILI_NIMI_PITUUS } }}
        helperText={tp("profiilinNimiHelp")}
      />
      <TextField
        label={tp("profiilinNimiLabelSv")}
        value={profiilinNimi.sv ?? ""}
        onChange={(e) => setKieli("sv", e.target.value)}
        size="small"
        fullWidth
        slotProps={{ htmlInput: { maxLength: MAX_PROFIILI_NIMI_PITUUS } }}
        helperText={tp("profiilinNimiKaannosHelp")}
      />
      <TextField
        label={tp("profiilinNimiLabelEn")}
        value={profiilinNimi.en ?? ""}
        onChange={(e) => setKieli("en", e.target.value)}
        size="small"
        fullWidth
        slotProps={{ htmlInput: { maxLength: MAX_PROFIILI_NIMI_PITUUS } }}
        helperText={tp("profiilinNimiKaannosHelp")}
      />
    </Stack>
  );
}

/** Vaihe 2: osaamisalojen + tutkintonimikkeiden valinta. */
function StepOsaamisala({
  tp,
  loc,
  detail,
  selectedOsaamisalat,
  toggleOsaamisala,
  selectedTutkintonimikkeet,
  toggleTutkintonimike,
}: {
  tp: Tp;
  loc: Loc;
  detail: ProfiiliDetail | null;
  selectedOsaamisalat: Set<string>;
  toggleOsaamisala: (koodi: string) => void;
  selectedTutkintonimikkeet: Set<string>;
  toggleTutkintonimike: (id: string) => void;
}) {
  if (!detail) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  const nimikkeet = detail.tutkintonimikkeet;
  const nimikkeetByOsaamisala = new Map<string, AdminTutkintonimike[]>();
  const litteatNimikkeet: AdminTutkintonimike[] = [];
  for (const n of nimikkeet) {
    if (n.osaamisalaKoodi == null) {
      litteatNimikkeet.push(n);
    } else {
      const arr = nimikkeetByOsaamisala.get(n.osaamisalaKoodi) ?? [];
      arr.push(n);
      nimikkeetByOsaamisala.set(n.osaamisalaKoodi, arr);
    }
  }
  const onOsaamisaloja = detail.osaamisalat.length > 0;
  const onNimikkeita = nimikkeet.length > 0;

  const stepTitle = onOsaamisaloja
    ? onNimikkeita
      ? tp("osaamisalatNimikkeetTitle")
      : tp("osaamisalatTitle")
    : onNimikkeita
      ? tp("tutkintonimikkeetTitle")
      : tp("osaamisalatNimikkeetTitle");

  return (
    <Stack spacing={2}>
      <Typography variant="h4" component="h3" sx={{ fontSize: 18 }}>
        {stepTitle}
      </Typography>
      {!onOsaamisaloja && !onNimikkeita ? (
        <Alert severity="info" variant="outlined">
          {tp("eiOsaamisaloitaEikaNimikkeita")}
        </Alert>
      ) : onOsaamisaloja ? (
        <>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {onNimikkeita ? tp("osaamisalatNimikkeetHelp") : tp("osaamisalatHelp")}
          </Typography>
          <FormGroup>
            {detail.osaamisalat.map((o) => {
              const omatNimikkeet = nimikkeetByOsaamisala.get(o.koodiArvo) ?? [];
              const osaamisalaValittu = selectedOsaamisalat.has(o.koodiArvo);
              return (
                <Box key={o.koodiArvo}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={osaamisalaValittu}
                        onChange={() => toggleOsaamisala(o.koodiArvo)}
                      />
                    }
                    label={loc(o.nimi)}
                  />
                  {omatNimikkeet.length > 0 && (
                    <FormGroup sx={{ ml: 4 }}>
                      {omatNimikkeet.map((n) => (
                        <FormControlLabel
                          key={n.id}
                          control={
                            <Checkbox
                              size="small"
                              disabled={!osaamisalaValittu}
                              checked={selectedTutkintonimikkeet.has(n.id)}
                              onChange={() => toggleTutkintonimike(n.id)}
                            />
                          }
                          label={loc(n.nimi)}
                        />
                      ))}
                    </FormGroup>
                  )}
                </Box>
              );
            })}
          </FormGroup>
          {!onNimikkeita && (
            <Alert severity="info" variant="outlined">
              {tp("eiNimikkeitaHuom")}
            </Alert>
          )}
        </>
      ) : (
        <>
          <Alert severity="info" variant="outlined">
            {tp("eiOsaamisaloitaHuom")}
          </Alert>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {tp("tutkintonimikkeetHelp")}
          </Typography>
          <FormGroup>
            {litteatNimikkeet.map((n) => (
              <FormControlLabel
                key={n.id}
                control={
                  <Checkbox
                    checked={selectedTutkintonimikkeet.has(n.id)}
                    onChange={() => toggleTutkintonimike(n.id)}
                  />
                }
                label={loc(n.nimi)}
              />
            ))}
          </FormGroup>
        </>
      )}
    </Stack>
  );
}

/** Vaihe 3: tutkinnon osat ryhmiteltynä (YTO ja TOTSU rajattavissa). */
function StepOsat({
  tp,
  loc,
  detail,
  selectedOsaamisalat,
  kaytossa,
  toggleOsa,
  setGroupKaytossa,
  showFilter,
  setShowFilter,
}: {
  tp: Tp;
  loc: Loc;
  detail: ProfiiliDetail | null;
  selectedOsaamisalat: Set<string>;
  kaytossa: Set<string>;
  toggleOsa: (koodi: string) => void;
  setGroupKaytossa: (ryhma: TutkinnonOsaRyhma, kaytossa: boolean) => void;
  showFilter: ShowFilter;
  setShowFilter: (v: ShowFilter) => void;
}) {
  if (!detail) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  return (
    <Box>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        useFlexGap
        sx={{ mb: 1 }}
      >
        <Typography variant="h4" component="h3" sx={{ fontSize: 18 }}>
          {tp("osatTitle")}
        </Typography>
        <TextField
          select
          size="small"
          label={tp("show.label")}
          value={showFilter}
          onChange={(e) => setShowFilter(e.target.value as ShowFilter)}
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="kaikki">{tp("show.kaikki")}</MenuItem>
          <MenuItem value="kaytossa">{tp("show.kaytossa")}</MenuItem>
          <MenuItem value="pois">{tp("show.pois")}</MenuItem>
        </TextField>
      </Stack>

      <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
        {tp("osatHelp")}
      </Typography>

      <Stack spacing={2}>
        {detail.ryhmat.map((ryhma) => (
          <OsaRyhma
            key={`${ryhma.pakollisuus}:${ryhma.osaamisalaKoodi ?? ""}:${loc(ryhma.nimi)}`}
            ryhma={ryhma}
            tp={tp}
            loc={loc}
            kaytossa={kaytossa}
            toggleOsa={toggleOsa}
            setGroupKaytossa={setGroupKaytossa}
            showFilter={showFilter}
            osaamisalaValittu={naytaOsaamisalaRyhma(ryhma, selectedOsaamisalat)}
          />
        ))}
      </Stack>
    </Box>
  );
}

function OsaRyhma({
  ryhma,
  tp,
  loc,
  kaytossa,
  toggleOsa,
  setGroupKaytossa,
  showFilter,
  osaamisalaValittu,
}: {
  ryhma: TutkinnonOsaRyhma;
  tp: Tp;
  loc: Loc;
  kaytossa: Set<string>;
  toggleOsa: (koodi: string) => void;
  setGroupKaytossa: (ryhma: TutkinnonOsaRyhma, kaytossa: boolean) => void;
  showFilter: ShowFilter;
  /** `false` = osaamisalakohtainen ryhmä, jonka osaamisala on rajattu pois. */
  osaamisalaValittu: boolean;
}) {
  const disabloitu = !osaamisalaValittu;
  const isKaytossa = (koodi: string) => !disabloitu && kaytossa.has(koodi);
  const visibleOsat = ryhma.osat.filter((osa) => {
    if (showFilter === "kaytossa") return isKaytossa(osa.koodiArvo);
    if (showFilter === "pois") return !isKaytossa(osa.koodiArvo);
    return true;
  });

  if (visibleOsat.length === 0) return null;

  const valittu = ryhma.osat.filter((o) => isKaytossa(o.koodiArvo)).length;

  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: "outlineVariant",
        borderRadius: 1,
        p: 1.5,
        opacity: disabloitu ? 0.6 : 1,
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        useFlexGap
        sx={{ mb: 1 }}
      >
        <Box>
          <Typography sx={{ fontWeight: 600 }}>{loc(ryhma.nimi)}</Typography>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {disabloitu
              ? tp("osaamisalaEiValittu")
              : tp("partsSelected", { valittu, yhteensa: ryhma.osat.length })}
          </Typography>
        </Box>
        {!disabloitu && (
          <Stack direction="row" spacing={1}>
            <Button size="small" onClick={() => setGroupKaytossa(ryhma, true)}>
              {tp("selectAll")}
            </Button>
            <Button size="small" onClick={() => setGroupKaytossa(ryhma, false)}>
              {tp("clearAll")}
            </Button>
          </Stack>
        )}
      </Stack>
      <FormGroup>
        {visibleOsat.map((osa) => (
          <FormControlLabel
            key={osa.koodiArvo}
            control={
              <Checkbox
                checked={isKaytossa(osa.koodiArvo)}
                disabled={disabloitu}
                onChange={() => toggleOsa(osa.koodiArvo)}
              />
            }
            label={
              <Box component="span">
                {loc(osa.nimi)}
                <Typography
                  component="span"
                  variant="body2"
                  sx={{ color: "text.secondary", ml: 1 }}
                >
                  {tp("osaId", { id: osa.koodiArvo })}
                </Typography>
                {osa.laajuus != null && (
                  <Typography
                    component="span"
                    variant="body2"
                    sx={{ color: "text.secondary", ml: 1 }}
                  >
                    {tp("osaLaajuus", { laajuus: osa.laajuus })}
                  </Typography>
                )}
              </Box>
            }
          />
        ))}
      </FormGroup>
    </Box>
  );
}
