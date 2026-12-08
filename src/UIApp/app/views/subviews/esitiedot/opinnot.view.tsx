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

import {
  Box,
  Checkbox,
  Container,
  Divider,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import {
  type KoulutusTyyppi,
  MAX_ESITIETO_TEKSTIN_PITUUS,
  type MuuKoulutus,
  type OpinnotPerusKoulu,
  type OpinnotPerusKouluStatus,
  type OpinnotUlkomailla,
  type OpiskelijaKoulutus,
  type OpiskelijaProfiiliInput,
} from "@ostu/models";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  fieldsetFormControlSx,
  focusFirstError,
  shakeErrorElements,
  type ViewProps,
} from "~/types/view.props";
import { sanitizeUserInput } from "~/utils/inputSanitization";
import { onkoVuosiAlueella } from "~/utils/yearValidation";

export type ForeignStudyType =
  | "lukioVastaava"
  | "ammatillinenVastaava"
  | "ammattikorkeaVastaava"
  | "yliopistoVastaava"
  | "muu";
const FOREIGN_STUDY_OPTIONS: ForeignStudyType[] = [
  "lukioVastaava",
  "ammatillinenVastaava",
  "ammattikorkeaVastaava",
  "yliopistoVastaava",
  "muu",
];
const foreignOptionLabelKey: Record<ForeignStudyType, string> = {
  lukioVastaava: "opinnot.ulkomailla.types.lukio",
  ammatillinenVastaava: "opinnot.ulkomailla.types.ammatillinen",
  ammattikorkeaVastaava: "opinnot.ulkomailla.types.ammattikorkea",
  yliopistoVastaava: "opinnot.ulkomailla.types.yliopisto",
  muu: "opinnot.ulkomailla.types.muu",
};
type OpinnotForm = {
  peruskouluStatus?: "valmistunut" | "osittain_tai_epavarma" | "ei_kaynyt";
  peruskouluMaa?: "suomi" | "muu";
  valmistumisvuosi?: string;
  suomenJalkiOpinnot: Array<KoulutusTyyppi>;
  muuKuvaus?: string;
  ulkomailla?: "kylla" | "ei";
  ulkomaanOpinnotTyypit: Array<ForeignStudyType>;
  ulkomaaLukioKuvaus?: string;
  ulkomaaAmmatillinenKuvaus?: string;
  ulkomaaAmmattikorkeaKuvaus?: string;
  ulkomaaYliopistoKuvaus?: string;
  ulkomaaMuuKuvaus?: string;
};
export default function OpinnotView({
  opiskelijaProfiili,
  setOpiskelijaProfiili,
  onValidityChange,
  triggerValidation,
  onJatkoOpinnotChange,
  initialJatkoOpinnot,
}: {
  opiskelijaProfiili: OpiskelijaProfiiliInput;
  setOpiskelijaProfiili: (
    updater: OpiskelijaProfiiliInput | ((prev: OpiskelijaProfiiliInput) => OpiskelijaProfiiliInput),
  ) => void;
  onJatkoOpinnotChange?: (val: KoulutusTyyppi[]) => void;
  initialJatkoOpinnot?: KoulutusTyyppi[];
} & Partial<ViewProps>) {
  const { t } = useTranslation();
  const typesFromProfile: KoulutusTyyppi[] =
    (opiskelijaProfiili?.opinnot?.koulutukset?.length ?? 0) > 0
      ? (Array.from(
          new Set(
            (opiskelijaProfiili.opinnot.koulutukset as OpiskelijaKoulutus[])
              .map((k) => k?.tyyppi)
              .filter(Boolean),
          ),
        ) as KoulutusTyyppi[])
      : [];
  const preselectedTypes: KoulutusTyyppi[] =
    initialJatkoOpinnot && initialJatkoOpinnot.length > 0 ? initialJatkoOpinnot : typesFromProfile;
  const existingMuuKoulutus = (
    (opiskelijaProfiili?.opinnot?.koulutukset as OpiskelijaKoulutus[]) ?? []
  ).find((k): k is MuuKoulutus => k.tyyppi === "muu");
  const defaultMuuKuvaus = existingMuuKoulutus?.kuvaus || undefined;
  const existingPerusKoulu =
    (opiskelijaProfiili?.opinnot?.perusKoulu as Partial<OpinnotPerusKoulu> | undefined) ?? {};
  const existingUlkomailla =
    (opiskelijaProfiili?.opinnotUlkomailla as Partial<OpinnotUlkomailla> | undefined) ?? null;
  const hasUlkomaillaAnswer = typeof existingUlkomailla?.suorittanut === "boolean";
  const defaultUlkomailla: OpinnotForm["ulkomailla"] = hasUlkomaillaAnswer
    ? existingUlkomailla?.suorittanut
      ? "kylla"
      : "ei"
    : undefined;
  const foreignOpinnotArray = Array.isArray(existingUlkomailla?.opinnot)
    ? existingUlkomailla.opinnot
    : [];
  const defaultUlkomaanTyypit: ForeignStudyType[] =
    foreignOpinnotArray.length > 0
      ? Array.from(new Set(foreignOpinnotArray.map((o: { tyyppi: ForeignStudyType }) => o.tyyppi)))
      : [];
  const getKuvausByType = (tyyppi: ForeignStudyType): string | undefined => {
    const item = foreignOpinnotArray.find(
      (o: { tyyppi: ForeignStudyType; kuvaus?: string }) => o.tyyppi === tyyppi,
    );
    return item?.kuvaus || undefined;
  };
  const defaultPeruskouluMaa: OpinnotForm["peruskouluMaa"] =
    existingPerusKoulu?.suoritettuSuomessa === true
      ? "suomi"
      : existingPerusKoulu?.suoritettuSuomessa === false
        ? "muu"
        : undefined;
  const {
    control,
    watch,
    getValues,
    handleSubmit,
    formState: { errors, isValid },
  } = useForm<OpinnotForm>({
    mode: "onTouched",
    reValidateMode: "onChange",
    shouldUnregister: true,
    defaultValues: {
      peruskouluStatus: existingPerusKoulu?.status as OpinnotForm["peruskouluStatus"],
      peruskouluMaa: defaultPeruskouluMaa,
      valmistumisvuosi:
        existingPerusKoulu?.valmistumisvuosi != null
          ? String(existingPerusKoulu.valmistumisvuosi)
          : undefined,
      suomenJalkiOpinnot: preselectedTypes ?? [],
      muuKuvaus: defaultMuuKuvaus,
      ulkomailla: defaultUlkomailla,
      ulkomaanOpinnotTyypit: defaultUlkomaanTyypit,
      ulkomaaLukioKuvaus: getKuvausByType("lukioVastaava"),
      ulkomaaAmmatillinenKuvaus: getKuvausByType("ammatillinenVastaava"),
      ulkomaaAmmattikorkeaKuvaus: getKuvausByType("ammattikorkeaVastaava"),
      ulkomaaYliopistoKuvaus: getKuvausByType("yliopistoVastaava"),
      ulkomaaMuuKuvaus: getKuvausByType("muu"),
    },
  });
  const peruskouluStatus = watch("peruskouluStatus");
  const peruskouluMaa = watch("peruskouluMaa");
  const showGradYear = peruskouluStatus === "valmistunut";
  const showPerusLocation =
    peruskouluStatus === "valmistunut" || peruskouluStatus === "osittain_tai_epavarma";
  const suomenJalkiOpinnot = watch("suomenJalkiOpinnot") ?? [];
  const showMuuKuvaus = suomenJalkiOpinnot.includes("muu");
  const muuSuomiKuvaus = watch("muuKuvaus");
  const ulkomailla = watch("ulkomailla");
  const showForeignDetails = ulkomailla === "kylla";
  const ulkomaanOpinnotTyypit = watch("ulkomaanOpinnotTyypit") ?? [];
  const showForeignAmmatillinen =
    showForeignDetails && ulkomaanOpinnotTyypit.includes("ammatillinenVastaava");
  const showForeignMuu = showForeignDetails && ulkomaanOpinnotTyypit.includes("muu");
  const valmistumisvuosi = watch("valmistumisvuosi");
  const ulkomaaLukioKuvaus = watch("ulkomaaLukioKuvaus");
  const ulkomaaAmmatillinenKuvaus = watch("ulkomaaAmmatillinenKuvaus");
  const ulkomaaAmmattikorkeaKuvaus = watch("ulkomaaAmmattikorkeaKuvaus");
  const ulkomaaYliopistoKuvaus = watch("ulkomaaYliopistoKuvaus");
  const ulkomaaMuuKuvaus = watch("ulkomaaMuuKuvaus");
  useEffect(() => {
    const isActuallyValid =
      !!isValid && !!peruskouluStatus && (!showPerusLocation || !!peruskouluMaa) && !!ulkomailla;
    onValidityChange?.(isActuallyValid);
  }, [isValid, peruskouluStatus, showPerusLocation, peruskouluMaa, ulkomailla, onValidityChange]);
  useEffect(() => {
    if (triggerValidation) {
      handleSubmit(
        () => {},
        () =>
          requestAnimationFrame(() => {
            shakeErrorElements();
            focusFirstError();
          }),
      )();
    }
  }, [triggerValidation, handleSubmit]);
  const optionLabelKey: Record<KoulutusTyyppi, string> = {
    lukio: "opinnot.jatkoOpinnot.options.lukio",
    ammatillinenKoulutus: "opinnot.jatkoOpinnot.options.ammatillinenKoulutus",
    ammattikorkeakoulu: "opinnot.jatkoOpinnot.options.ammattikorkeakoulu",
    yliopisto: "opinnot.jatkoOpinnot.options.yliopisto",
    muu: "opinnot.jatkoOpinnot.options.muu",
  } as const;
  const koulutusOptions: KoulutusTyyppi[] = [
    "lukio",
    "ammatillinenKoulutus",
    "ammattikorkeakoulu",
    "yliopisto",
    "muu",
  ];
  // biome-ignore lint/correctness/useExhaustiveDependencies: taulukot verrataan JSON.stringify-syvävertailulla; showMuuKuvaus johdetaan niistä
  useEffect(() => {
    setOpiskelijaProfiili((prev) => {
      const safeLukio = sanitizeUserInput(ulkomaaLukioKuvaus ?? "");
      const safeAmmatillinen = sanitizeUserInput(ulkomaaAmmatillinenKuvaus ?? "");
      const safeAmk = sanitizeUserInput(ulkomaaAmmattikorkeaKuvaus ?? "");
      const safeYliopisto = sanitizeUserInput(ulkomaaYliopistoKuvaus ?? "");
      const safeMuu = sanitizeUserInput(ulkomaaMuuKuvaus ?? "");
      const safeSuomiMuu = sanitizeUserInput(muuSuomiKuvaus ?? "");
      const buildForeignItems = () => {
        if (ulkomailla !== "kylla")
          return [] as Array<{
            tyyppi: ForeignStudyType;
            kuvaus: string;
          }>;
        const items: Array<{
          tyyppi: ForeignStudyType;
          kuvaus: string;
        }> = [];
        const addIf = (tyyppi: ForeignStudyType, value: string) => {
          if (!ulkomaanOpinnotTyypit.includes(tyyppi)) return;
          const trimmed = value.trim();
          if (!trimmed) return;
          items.push({ tyyppi, kuvaus: trimmed });
        };
        addIf("lukioVastaava", safeLukio);
        addIf("ammatillinenVastaava", safeAmmatillinen);
        addIf("ammattikorkeaVastaava", safeAmk);
        addIf("yliopistoVastaava", safeYliopisto);
        addIf("muu", safeMuu);
        return items;
      };
      const foreignItems = buildForeignItems();
      const koulutukset = (prev.opinnot.koulutukset ?? []).filter((k) =>
        suomenJalkiOpinnot.includes(k.tyyppi as KoulutusTyyppi),
      );
      if (showMuuKuvaus && safeSuomiMuu.trim()) {
        const existingMuuIdx = koulutukset.findIndex((k) => k.tyyppi === "muu");
        const muuItem = { tyyppi: "muu" as const, kuvaus: safeSuomiMuu.trim() };
        if (existingMuuIdx > -1) {
          koulutukset[existingMuuIdx] = { ...koulutukset[existingMuuIdx], ...muuItem };
        } else {
          koulutukset.push(muuItem);
        }
      } else {
      }
      return {
        ...prev,
        opinnot: {
          perusKoulu: {
            ...prev.opinnot.perusKoulu,
            status: (peruskouluStatus ?? prev.opinnot.perusKoulu.status) as OpinnotPerusKouluStatus,
            valmistumisvuosi: showGradYear && valmistumisvuosi ? Number(valmistumisvuosi) : null,
            suoritettuSuomessa: showPerusLocation
              ? peruskouluMaa === "suomi"
                ? true
                : peruskouluMaa === "muu"
                  ? false
                  : null
              : null,
          },
          koulutukset,
        },
        luvatJaKortit: prev.luvatJaKortit,
        opinnotUlkomailla: {
          ...prev.opinnotUlkomailla,
          suorittanut: ulkomailla === "kylla" ? true : ulkomailla === "ei" ? false : undefined,
          opinnot: foreignItems,
        },
      };
    });
  }, [
    peruskouluStatus,
    showGradYear,
    valmistumisvuosi,
    showPerusLocation,
    peruskouluMaa,
    ulkomailla,
    JSON.stringify(ulkomaanOpinnotTyypit),
    JSON.stringify(suomenJalkiOpinnot),
    muuSuomiKuvaus,
    ulkomaaLukioKuvaus,
    ulkomaaAmmatillinenKuvaus,
    ulkomaaAmmattikorkeaKuvaus,
    ulkomaaYliopistoKuvaus,
    ulkomaaMuuKuvaus,
    setOpiskelijaProfiili,
    t,
  ]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: onJatkoOpinnotChange on vanhemman inline-funktio; ilmoitetaan vain sisällön muuttuessa
  useEffect(() => {
    onJatkoOpinnotChange?.(suomenJalkiOpinnot as KoulutusTyyppi[]);
  }, [JSON.stringify(suomenJalkiOpinnot)]);
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={4}>
        <Typography variant="subPageTitle" component="h1">
          {t("opinnot.heading")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          * = {t("common.required")}
        </Typography>

        <Box>
          <Stack spacing={3}>
            <Typography variant="h2" component="h2">
              {t("opinnot.perusKoulu.sectionTitle")}
            </Typography>

            <FormControl
              component="fieldset"
              {...((!!errors.peruskouluStatus || (showGradYear && !!errors.valmistumisvuosi)) && {
                "data-error-shake": true,
              })}
              sx={fieldsetFormControlSx(
                !!errors.peruskouluStatus || (showGradYear && !!errors.valmistumisvuosi),
              )}
              required
              error={!!errors.peruskouluStatus || (showGradYear && !!errors.valmistumisvuosi)}
            >
              <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
                {t("opinnot.perusKoulu.statusQuestion")}
                <span style={visuallyHidden}> ({t("common.required")})</span>
              </FormLabel>
              <Controller
                name="peruskouluStatus"
                control={control}
                rules={{ required: t("opinnot.errors.peruskouluStatus_required") as string }}
                render={({ field }) => (
                  <RadioGroup
                    aria-required="true"
                    value={field.value ?? ""}
                    onChange={(_, v) => field.onChange(v)}
                  >
                    <FormControlLabel
                      value="valmistunut"
                      control={<Radio />}
                      label={t("opinnot.perusKoulu.opt_graduated")}
                    />
                    <FormControlLabel
                      value="osittain_tai_epavarma"
                      control={<Radio />}
                      label={t("opinnot.perusKoulu.opt_partial")}
                    />
                    <FormControlLabel
                      value="ei_kaynyt"
                      control={<Radio />}
                      label={t("opinnot.perusKoulu.opt_none")}
                    />
                  </RadioGroup>
                )}
              />
              {errors.peruskouluStatus && (
                <FormHelperText error role="alert">
                  {errors.peruskouluStatus.message as string}
                </FormHelperText>
              )}

              {showGradYear && (
                <Box sx={{ mt: 2, maxWidth: 200 }}>
                  <Controller
                    name="valmistumisvuosi"
                    control={control}
                    rules={{
                      validate: (v) => {
                        if (!showGradYear) return true;
                        if (!v || v.trim() === "")
                          return t("opinnot.errors.grad_year_required") as string;
                        const ok = onkoVuosiAlueella(v, { min: 1960 });
                        return ok || (t("opinnot.errors.grad_year_invalid") as string);
                      },
                    }}
                    render={({ field, fieldState }) => (
                      <TextField
                        {...field}
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(e.target.value)}
                        fullWidth
                        type="text"
                        label={t("opinnot.perusKoulu.gradYear")}
                        required
                        slotProps={{ input: { inputProps: { maxLength: 4 } } }}
                        error={!!fieldState.error}
                        helperText={fieldState.error?.message || " "}
                      />
                    )}
                  />
                </Box>
              )}
            </FormControl>

            {showPerusLocation && (
              <FormControl
                component="fieldset"
                {...(!!errors.peruskouluMaa && { "data-error-shake": true })}
                sx={fieldsetFormControlSx(!!errors.peruskouluMaa)}
                required
                error={!!errors.peruskouluMaa}
              >
                <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
                  {t("opinnot.perusKoulu.locationQuestion")}
                  <span style={visuallyHidden}> ({t("common.required")})</span>
                </FormLabel>
                <Controller
                  name="peruskouluMaa"
                  control={control}
                  rules={{
                    validate: (v) => {
                      const status = getValues("peruskouluStatus");
                      if (!status || status === "ei_kaynyt") return true;
                      return v ? true : (t("opinnot.errors.peruskoulu_maa_required") as string);
                    },
                  }}
                  render={({ field }) => (
                    <RadioGroup
                      aria-required="true"
                      value={field.value ?? ""}
                      onChange={(_, v) => field.onChange(v)}
                    >
                      <FormControlLabel
                        value="suomi"
                        control={<Radio />}
                        label={t("opinnot.perusKoulu.locationFinland")}
                      />
                      <FormControlLabel
                        value="muu"
                        control={<Radio />}
                        label={t("opinnot.perusKoulu.locationAbroad")}
                      />
                    </RadioGroup>
                  )}
                />
                {errors.peruskouluMaa && (
                  <FormHelperText error role="alert">
                    {errors.peruskouluMaa.message as string}
                  </FormHelperText>
                )}
              </FormControl>
            )}
          </Stack>
        </Box>

        <Divider />

        <Box>
          <Stack spacing={3}>
            <Typography variant="h2" component="h2">
              {t("opinnot.afterBasic.heading")}
            </Typography>

            <FormControl
              component="fieldset"
              {...(!!errors.suomenJalkiOpinnot && { "data-error-shake": true })}
              sx={fieldsetFormControlSx(!!errors.suomenJalkiOpinnot)}
              error={!!errors.suomenJalkiOpinnot}
              aria-describedby="jatko-opinnot-desc"
            >
              <FormLabel component="legend" sx={{ typography: "h4", mb: 1.5 }}>
                {t("opinnot.jatkoOpinnot.title")}
              </FormLabel>
              <Typography
                id="jatko-opinnot-desc"
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5 }}
              >
                {t("opinnot.jatkoOpinnot.description")}
              </Typography>
              <Controller
                name="suomenJalkiOpinnot"
                control={control}
                render={({ field, fieldState }) => (
                  <>
                    <Stack spacing={1} sx={{ mt: 1 }}>
                      {koulutusOptions.map((key) => (
                        <FormControlLabel
                          key={key}
                          control={
                            <Checkbox
                              checked={(field.value ?? []).includes(key)}
                              onChange={(e) => {
                                const current = new Set<KoulutusTyyppi>(
                                  (field.value ?? []) as KoulutusTyyppi[],
                                );
                                if (e.target.checked) current.add(key);
                                else current.delete(key);
                                field.onChange(Array.from(current));
                              }}
                            />
                          }
                          label={t(optionLabelKey[key])}
                        />
                      ))}
                    </Stack>
                    {fieldState.error && (
                      <FormHelperText error role="alert">
                        {fieldState.error.message as string}
                      </FormHelperText>
                    )}
                  </>
                )}
              />
              {showMuuKuvaus && (
                <Controller
                  name="muuKuvaus"
                  control={control}
                  rules={{
                    validate: (v) =>
                      !showMuuKuvaus ||
                      (v && v.trim() !== "") ||
                      (t("opinnot.errors.muu_required") as string),
                  }}
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      sx={{ mt: 1 }}
                      fullWidth
                      required
                      multiline
                      minRows={3}
                      label={t("opinnot.jatkoOpinnot.otherLabel")}
                      slotProps={{
                        input: { inputProps: { maxLength: MAX_ESITIETO_TEKSTIN_PITUUS } },
                      }}
                      error={!!fieldState.error}
                      helperText={fieldState.error?.message || t("common.eiArkaluonteisiaTietoja")}
                    />
                  )}
                />
              )}
            </FormControl>
          </Stack>
        </Box>

        <Box>
          <Stack spacing={3}>
            <Typography variant="h2" component="h2">
              {t("opinnot.ulkomailla.sectionTitle")}
            </Typography>

            <FormControl
              component="fieldset"
              {...(!!errors.ulkomailla && { "data-error-shake": true })}
              sx={fieldsetFormControlSx(!!errors.ulkomailla)}
              required
              error={!!errors.ulkomailla}
              aria-describedby="ulkomailla-desc"
            >
              <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
                {t("opinnot.ulkomailla.title")}
                <span style={visuallyHidden}> ({t("common.required")})</span>
              </FormLabel>
              <Typography
                id="ulkomailla-desc"
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5 }}
              >
                {t("opinnot.ulkomailla.description")}
              </Typography>
              <Controller
                name="ulkomailla"
                control={control}
                rules={{ required: t("opinnot.errors.ulkomailla_required") as string }}
                render={({ field }) => (
                  <RadioGroup
                    aria-required="true"
                    row
                    value={field.value ?? ""}
                    onChange={(_, v) => field.onChange(v)}
                  >
                    <FormControlLabel value="kylla" control={<Radio />} label={t("common.yes")} />
                    <FormControlLabel value="ei" control={<Radio />} label={t("common.no")} />
                  </RadioGroup>
                )}
              />
              {errors.ulkomailla && (
                <FormHelperText error role="alert">
                  {errors.ulkomailla.message as string}
                </FormHelperText>
              )}
            </FormControl>

            {showForeignDetails && (
              <FormControl
                component="fieldset"
                {...((!!errors.ulkomaanOpinnotTyypit ||
                  (showForeignAmmatillinen && !!errors.ulkomaaAmmatillinenKuvaus) ||
                  (showForeignMuu && !!errors.ulkomaaMuuKuvaus)) && { "data-error-shake": true })}
                sx={fieldsetFormControlSx(
                  !!errors.ulkomaanOpinnotTyypit ||
                    (showForeignAmmatillinen && !!errors.ulkomaaAmmatillinenKuvaus) ||
                    (showForeignMuu && !!errors.ulkomaaMuuKuvaus),
                )}
                error={
                  !!errors.ulkomaanOpinnotTyypit ||
                  (showForeignAmmatillinen && !!errors.ulkomaaAmmatillinenKuvaus) ||
                  (showForeignMuu && !!errors.ulkomaaMuuKuvaus)
                }
                aria-describedby="ulkomaan-tyypit-desc"
              >
                <FormLabel component="legend" sx={{ typography: "h4", mb: 1.5 }}>
                  {t("opinnot.ulkomailla.typesQuestion")}
                </FormLabel>
                <Typography
                  id="ulkomaan-tyypit-desc"
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 0.5 }}
                >
                  {t("opinnot.ulkomailla.typesDescription")}
                </Typography>
                <Controller
                  name="ulkomaanOpinnotTyypit"
                  control={control}
                  rules={{
                    validate: (value) => {
                      const u = getValues("ulkomailla");
                      if (u !== "kylla") return true;
                      const arr = value ?? [];
                      return (
                        (Array.isArray(arr) && arr.length > 0) ||
                        (t("opinnot.errors.ulkomaan_tyypit_required") as string)
                      );
                    },
                  }}
                  render={({ field, fieldState }) => (
                    <>
                      <Stack spacing={1} sx={{ mt: 1 }}>
                        {FOREIGN_STUDY_OPTIONS.map((key) => {
                          const checked = (field.value ?? []).includes(key);
                          const fieldName =
                            key === "lukioVastaava"
                              ? "ulkomaaLukioKuvaus"
                              : key === "ammatillinenVastaava"
                                ? "ulkomaaAmmatillinenKuvaus"
                                : key === "ammattikorkeaVastaava"
                                  ? "ulkomaaAmmattikorkeaKuvaus"
                                  : key === "yliopistoVastaava"
                                    ? "ulkomaaYliopistoKuvaus"
                                    : "ulkomaaMuuKuvaus";
                          const errorKeyMap: Record<string, string> = {
                            lukioVastaava: "opinnot.errors.ulkomaa_lukio_required",
                            ammatillinenVastaava: "opinnot.errors.ulkomaa_ammatillinen_required",
                            ammattikorkeaVastaava: "opinnot.errors.ulkomaa_ammattikorkea_required",
                            yliopistoVastaava: "opinnot.errors.ulkomaa_yliopisto_required",
                            muu: "opinnot.errors.ulkomaa_muu_required",
                          };
                          const errorKey =
                            errorKeyMap[key] ?? "opinnot.errors.ulkomaa_ammatillinen_required";
                          const labelKey =
                            key === "muu"
                              ? "opinnot.ulkomailla.muuDetailsLabel"
                              : "opinnot.ulkomailla.ammatillinenDetailsLabel";
                          return (
                            <Box key={key} sx={{ mb: checked ? 1.5 : 0 }}>
                              <FormControlLabel
                                control={
                                  <Checkbox
                                    checked={checked}
                                    onChange={(e) => {
                                      const current = new Set<ForeignStudyType>(
                                        (field.value ?? []) as ForeignStudyType[],
                                      );
                                      if (e.target.checked) current.add(key);
                                      else current.delete(key);
                                      field.onChange(Array.from(current));
                                    }}
                                  />
                                }
                                label={t(foreignOptionLabelKey[key])}
                              />
                              {checked && (
                                <Controller
                                  name={fieldName}
                                  control={control}
                                  rules={{
                                    validate: (v) => {
                                      const u = getValues("ulkomailla");
                                      const types = (getValues("ulkomaanOpinnotTyypit") ??
                                        []) as ForeignStudyType[];
                                      const needs = u === "kylla" && types.includes(key);
                                      if (!needs) return true;
                                      return (v && v.trim() !== "") || (t(errorKey) as string);
                                    },
                                  }}
                                  render={({ field: descField, fieldState: descState }) => (
                                    <TextField
                                      {...descField}
                                      sx={{ mt: 1, ml: 4, width: "calc(100% - 32px)" }}
                                      required
                                      multiline
                                      minRows={3}
                                      label={t(labelKey)}
                                      slotProps={{
                                        input: {
                                          inputProps: { maxLength: MAX_ESITIETO_TEKSTIN_PITUUS },
                                        },
                                      }}
                                      error={!!descState.error}
                                      helperText={
                                        descState.error?.message ||
                                        t("common.eiArkaluonteisiaTietoja")
                                      }
                                    />
                                  )}
                                />
                              )}
                            </Box>
                          );
                        })}
                      </Stack>
                      {fieldState.error && (
                        <FormHelperText error role="alert">
                          {fieldState.error.message as string}
                        </FormHelperText>
                      )}
                    </>
                  )}
                />
              </FormControl>
            )}
          </Stack>
        </Box>
      </Stack>
    </Container>
  );
}
