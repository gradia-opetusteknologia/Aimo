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
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  TextField,
} from "@mui/material";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { visuallyHidden } from "@mui/utils";
import type { OpiskelijaProfiiliInput } from "@ostu/models";
import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  fieldsetFormControlSx,
  focusFirstError,
  shakeErrorElements,
  type ViewProps,
} from "~/types/view.props";
import { onkoVuosiAlueella } from "~/utils/yearValidation";

type LukioForm = {
  valmistui?: "kylla" | "ei";
  valmistumisvuosi?: string;
  suorituksenOsuus?: "alle_puolet" | "noin_puolet" | "yli_puolet";
  aloittamisvuosi?: string;
  lopettamisvuosi?: string;
  jatkuuEdelleen?: boolean;
};
type Koulutus = OpiskelijaProfiiliInput["opinnot"]["koulutukset"][number];
export default function LukioOpinnotView({
  opiskelijaProfiili,
  setOpiskelijaProfiili,
  onValidityChange,
  triggerValidation,
}: {
  opiskelijaProfiili: OpiskelijaProfiiliInput;
  setOpiskelijaProfiili: (
    updater: OpiskelijaProfiiliInput | ((prev: OpiskelijaProfiiliInput) => OpiskelijaProfiiliInput),
  ) => void;
} & Partial<ViewProps>) {
  const { t } = useTranslation();
  const lukio = useMemo(
    () =>
      (opiskelijaProfiili?.opinnot?.koulutukset ?? []).find(
        (k): k is Extract<Koulutus, { tyyppi: "lukio" }> => k?.tyyppi === "lukio",
      ),
    [opiskelijaProfiili],
  );
  const {
    control,
    watch,
    handleSubmit,
    formState: { errors },
  } = useForm<LukioForm>({
    mode: "onTouched",
    reValidateMode: "onChange",
    shouldUnregister: true,
    defaultValues: {
      valmistui: lukio ? (lukio.valmistui ? "kylla" : "ei") : undefined,
      valmistumisvuosi: lukio?.valmistumisvuosi ? String(lukio.valmistumisvuosi) : undefined,
      suorituksenOsuus: lukio?.suorituksenOsuus ?? undefined,
      aloittamisvuosi: lukio?.aloittamisvuosi ? String(lukio.aloittamisvuosi) : undefined,
      lopettamisvuosi: lukio?.lopettamisvuosi ? String(lukio.lopettamisvuosi) : undefined,
      jatkuuEdelleen: !!(lukio && !lukio.valmistui && !lukio.lopettamisvuosi),
    },
  });
  const valmistui = watch("valmistui");
  const showGradYear = valmistui === "kylla";
  const showPartial = valmistui === "ei";
  const jatkuuEdelleen = watch("jatkuuEdelleen");
  const valmistumisvuosi = watch("valmistumisvuosi");
  const suorituksenOsuus = watch("suorituksenOsuus");
  const aloittamisvuosi = watch("aloittamisvuosi");
  const lopettamisvuosi = watch("lopettamisvuosi");
  useEffect(() => {
    const isValidYear = (v?: string) => !!v && onkoVuosiAlueella(v);
    let viewValid = false;
    if (valmistui === "kylla") {
      viewValid = isValidYear(valmistumisvuosi);
    } else if (valmistui === "ei") {
      const shareOk = !!suorituksenOsuus;
      const startOk = isValidYear(aloittamisvuosi);
      let endOk = true;
      let orderOk = true;
      if (!jatkuuEdelleen) {
        endOk = isValidYear(lopettamisvuosi);
        if (startOk && endOk) {
          const s = Number(aloittamisvuosi);
          const e = Number(lopettamisvuosi);
          if (e < s) orderOk = false;
        }
      }
      viewValid = shareOk && startOk && endOk && orderOk;
    } else {
      viewValid = false;
    }
    onValidityChange?.(viewValid);
  }, [
    valmistui,
    valmistumisvuosi,
    suorituksenOsuus,
    aloittamisvuosi,
    lopettamisvuosi,
    jatkuuEdelleen,
    onValidityChange,
  ]);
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
  useEffect(() => {
    setOpiskelijaProfiili((prev) => {
      const others = (prev.opinnot.koulutukset ?? []).filter((k) => k?.tyyppi !== "lukio");
      if (valmistui !== "kylla" && valmistui !== "ei") {
        return {
          ...prev,
          opinnot: {
            ...prev.opinnot,
            koulutukset: others,
          },
        };
      }
      const v = valmistui === "kylla";
      const lukioObj = {
        tyyppi: "lukio" as const,
        tutkintoTaiPaaine: "",
        valmistui: v,
        valmistumisvuosi: v
          ? showGradYear && valmistumisvuosi
            ? Number(valmistumisvuosi)
            : null
          : null,
        aloittamisvuosi: !v ? (aloittamisvuosi ? Number(aloittamisvuosi) : null) : null,
        lopettamisvuosi:
          !v && !jatkuuEdelleen ? (lopettamisvuosi ? Number(lopettamisvuosi) : null) : null,
        suorituksenOsuus: !v ? (suorituksenOsuus ?? null) : null,
      };
      return {
        ...prev,
        opinnot: {
          perusKoulu: prev.opinnot.perusKoulu,
          koulutukset: [...others, lukioObj],
        },
        luvatJaKortit: prev.luvatJaKortit,
      };
    });
  }, [
    valmistui,
    showGradYear,
    valmistumisvuosi,
    suorituksenOsuus,
    aloittamisvuosi,
    lopettamisvuosi,
    jatkuuEdelleen,
    setOpiskelijaProfiili,
  ]);
  const yearValidateReq = (value?: string) => {
    if (!value || value.trim() === "") return t("lukio.errors.year_required") as string;
    return onkoVuosiAlueella(value) || (t("lukio.errors.year_invalid") as string);
  };
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Typography variant="subPageTitle" component="h1">
          {t("lukio.heading")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          * = {t("common.required")}
        </Typography>

        <Box>
          <FormControl
            component="fieldset"
            {...(!!errors.valmistui && { "data-error-shake": true })}
            sx={fieldsetFormControlSx(!!errors.valmistui)}
            required
            error={!!errors.valmistui}
          >
            <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
              {t("lukio.graduatedQ")}
              <span style={visuallyHidden}> ({t("common.required")})</span>
            </FormLabel>
            <Controller
              name="valmistui"
              control={control}
              rules={{ required: t("lukio.errors.required") as string }}
              render={({ field, fieldState }) => (
                <>
                  <RadioGroup
                    aria-required="true"
                    row
                    value={field.value ?? ""}
                    onChange={(_, v) => field.onChange(v)}
                  >
                    <FormControlLabel value="kylla" control={<Radio />} label={t("common.yes")} />
                    <FormControlLabel value="ei" control={<Radio />} label={t("common.no")} />
                  </RadioGroup>
                  {fieldState.error && (
                    <FormHelperText error role="alert">
                      {fieldState.error.message as string}
                    </FormHelperText>
                  )}
                </>
              )}
            />
          </FormControl>
        </Box>

        {showGradYear && (
          <Controller
            name="valmistumisvuosi"
            control={control}
            rules={{ validate: yearValidateReq }}
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                value={field.value ?? ""}
                onChange={(e) => field.onChange(e.target.value)}
                label={t("lukio.gradYear")}
                required
                fullWidth
                slotProps={{ input: { inputProps: { maxLength: 4 } } }}
                error={!!fieldState.error}
                helperText={fieldState.error?.message || " "}
              />
            )}
          />
        )}

        {showPartial && (
          <>
            <FormControl
              component="fieldset"
              {...(!!errors.suorituksenOsuus && { "data-error-shake": true })}
              sx={fieldsetFormControlSx(!!errors.suorituksenOsuus)}
              required
              error={!!errors.suorituksenOsuus}
            >
              <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
                {t("lukio.shareQ")}
                <span style={visuallyHidden}> ({t("common.required")})</span>
              </FormLabel>
              <Controller
                name="suorituksenOsuus"
                control={control}
                rules={{ required: t("lukio.errors.required") as string }}
                render={({ field, fieldState }) => (
                  <>
                    <RadioGroup
                      aria-required="true"
                      value={field.value ?? ""}
                      onChange={(_, v) => field.onChange(v)}
                    >
                      <FormControlLabel
                        value="alle_puolet"
                        control={<Radio />}
                        label={t("lukio.share.alle_puolet")}
                      />
                      <FormControlLabel
                        value="noin_puolet"
                        control={<Radio />}
                        label={t("lukio.share.noin_puolet")}
                      />
                      <FormControlLabel
                        value="yli_puolet"
                        control={<Radio />}
                        label={t("lukio.share.yli_puolet")}
                      />
                    </RadioGroup>
                    {fieldState.error && (
                      <FormHelperText error role="alert">
                        {fieldState.error.message as string}
                      </FormHelperText>
                    )}
                  </>
                )}
              />
            </FormControl>

            <Stack direction="column" spacing={1}>
              <Controller
                name="aloittamisvuosi"
                control={control}
                rules={{ validate: yearValidateReq }}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(e.target.value)}
                    label={t("lukio.startYear")}
                    required
                    fullWidth
                    slotProps={{ input: { inputProps: { maxLength: 4 } } }}
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                  />
                )}
              />

              <Controller
                name="jatkuuEdelleen"
                control={control}
                render={({ field }) => (
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={!!field.value}
                        onChange={(e) => field.onChange(e.target.checked)}
                      />
                    }
                    label={t("lukio.continues")}
                  />
                )}
              />

              {!jatkuuEdelleen && (
                <Controller
                  name="lopettamisvuosi"
                  control={control}
                  rules={{
                    validate: (v) => {
                      const trimmed = (v ?? "").toString().trim();
                      if (trimmed === "") return t("lukio.errors.year_required") as string;
                      if (!onkoVuosiAlueella(trimmed))
                        return t("lukio.errors.year_invalid") as string;
                      const startStr = (aloittamisvuosi ?? "").toString().trim();
                      if (onkoVuosiAlueella(startStr)) {
                        const endNum = Number(trimmed);
                        const startNum = Number(startStr);
                        if (endNum < startNum) {
                          return t("lukio.errors.end_before_start") as string;
                        }
                      }
                      return true;
                    },
                  }}
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      value={field.value ?? ""}
                      onChange={(e) => field.onChange(e.target.value)}
                      label={t("lukio.endYear")}
                      required
                      fullWidth
                      slotProps={{ input: { inputProps: { maxLength: 4 } } }}
                      error={!!fieldState.error}
                      helperText={fieldState.error?.message || " "}
                    />
                  )}
                />
              )}
            </Stack>
          </>
        )}
      </Stack>
    </Container>
  );
}
