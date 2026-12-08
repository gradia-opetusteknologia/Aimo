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
  Checkbox,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import { MAX_ESITIETO_TEKSTIN_PITUUS } from "@ostu/models";
import { useEffect, useRef } from "react";
import { type Control, Controller, type UseFormTrigger, type UseFormWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import EntryCardBase from "~/components/opinnot/entry.card.base";

export type TyokokemusKorttiForm = {
  tehtava?: string;
  tyonantaja?: string;
  alkuKuukausi?: string;
  alkuVuosi?: string;
  loppuKuukausi?: string;
  loppuVuosi?: string;
  jatkuuEdelleen?: boolean;
  isPatkaTyo?: boolean;
  tyoaikamuoto?: string;
  kokonaiskestoKk?: string;
};
export type TyokokemusLomake = {
  items: TyokokemusKorttiForm[];
};
const kuukaudet = Array.from({ length: 12 }, (_, i) => String(i + 1));
export default function TyokokemusKortti({
  index,
  control,
  watch,
  onRemove,
  trigger,
  autoFocus,
  hasError = false,
  errorPulseToken = 0,
}: {
  index: number;
  control: Control<TyokokemusLomake>;
  watch: UseFormWatch<TyokokemusLomake>;
  onRemove?: () => void;
  trigger?: UseFormTrigger<TyokokemusLomake>;
  autoFocus?: boolean;
  hasError?: boolean;
  errorPulseToken?: number;
}) {
  const { t } = useTranslation();
  const loppuKuukausi = watch(`items.${index}.loppuKuukausi`);
  const alkuKuukausi = watch(`items.${index}.alkuKuukausi`);
  const alkuVuosi = watch(`items.${index}.alkuVuosi`);
  const jatkuuEdelleen = watch(`items.${index}.jatkuuEdelleen`);
  const isPatkaTyo = watch(`items.${index}.isPatkaTyo`);
  const prevLoppuKuu = useRef(loppuKuukausi);
  useEffect(() => {
    if (prevLoppuKuu.current === loppuKuukausi) {
      return;
    }
    prevLoppuKuu.current = loppuKuukausi;
    if (trigger) trigger(`items.${index}.loppuVuosi`);
  }, [loppuKuukausi, trigger, index]);
  const prevAlku = useRef(`${alkuKuukausi}-${alkuVuosi}`);
  useEffect(() => {
    const key = `${alkuKuukausi}-${alkuVuosi}`;
    if (prevAlku.current === key) {
      return;
    }
    prevAlku.current = key;
    if (trigger) trigger(`items.${index}.loppuVuosi`);
  }, [alkuKuukausi, alkuVuosi, trigger, index]);
  const prevJatkuu = useRef(jatkuuEdelleen);
  useEffect(() => {
    const was = !!prevJatkuu.current;
    prevJatkuu.current = jatkuuEdelleen;
    if (was && !jatkuuEdelleen && trigger) {
      trigger(`items.${index}.loppuKuukausi`);
      trigger(`items.${index}.loppuVuosi`);
    }
  }, [jatkuuEdelleen, trigger, index]);
  return (
    <EntryCardBase
      index={index}
      titleKey="tyokokemus.item.title"
      labelIndexKey="tyokokemus.item.label_index"
      removeLabelKey="tyokokemus.item.remove"
      onRemove={onRemove}
      titleOverride={`${t("tyokokemus.item.title")} ${index + 1}`}
      hideLabelIndex
      hasError={hasError}
      errorPulseToken={errorPulseToken}
    >
      <Stack spacing={2}>
        <Controller
          name={`items.${index}.isPatkaTyo`}
          control={control}
          render={({ field }) => (
            <FormControlLabel
              control={
                <Checkbox
                  checked={!!field.value}
                  onChange={(e) => field.onChange(e.target.checked)}
                />
              }
              label={t("tyokokemus.item.isPatkaTyo")}
            />
          )}
        />

        <Controller
          name={`items.${index}.tehtava`}
          control={control}
          rules={{ required: t("tyokokemus.item.errors.required") as string }}
          render={({ field, fieldState }) => (
            <TextField
              {...field}
              value={field.value ?? ""}
              onChange={(e) => field.onChange(e.target.value)}
              label={
                isPatkaTyo ? t("tyokokemus.item.tehtavaPatkaTyo") : t("tyokokemus.item.tehtava")
              }
              required
              fullWidth
              slotProps={{ input: { inputProps: { maxLength: MAX_ESITIETO_TEKSTIN_PITUUS } } }}
              error={!!fieldState.error}
              helperText={fieldState.error?.message || " "}
              autoFocus={autoFocus}
            />
          )}
        />

        <Controller
          name={`items.${index}.tyonantaja`}
          control={control}
          rules={{ required: t("tyokokemus.item.errors.required") as string }}
          render={({ field, fieldState }) => (
            <TextField
              {...field}
              value={field.value ?? ""}
              onChange={(e) => field.onChange(e.target.value)}
              label={
                isPatkaTyo
                  ? t("tyokokemus.item.tyonantajatPatkaTyo")
                  : t("tyokokemus.item.tyonantaja")
              }
              required
              fullWidth
              multiline={!!isPatkaTyo}
              minRows={isPatkaTyo ? 2 : undefined}
              slotProps={{ input: { inputProps: { maxLength: MAX_ESITIETO_TEKSTIN_PITUUS } } }}
              error={!!fieldState.error}
              helperText={fieldState.error?.message || " "}
            />
          )}
        />

        {!isPatkaTyo && (
          <FormControl component="fieldset" fullWidth required>
            <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
              {t("tyokokemus.item.tyoaikamuotoLabel")}
              <span style={visuallyHidden}> ({t("common.required")})</span>
            </FormLabel>
            <Controller
              name={`items.${index}.tyoaikamuoto`}
              control={control}
              rules={{ required: t("tyokokemus.item.errors.required") as string }}
              render={({ field, fieldState }) => (
                <>
                  <RadioGroup
                    aria-required="true"
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(e.target.value)}
                  >
                    <FormControlLabel
                      value="kokoaikainen"
                      control={<Radio />}
                      label={t("tyokokemus.item.kokoaikainen")}
                    />
                    <FormControlLabel
                      value="osa_aikainen"
                      control={<Radio />}
                      label={t("tyokokemus.item.osaAikainen")}
                    />
                  </RadioGroup>
                  {fieldState.error && (
                    <FormHelperText error role="alert">
                      {fieldState.error.message}
                    </FormHelperText>
                  )}
                </>
              )}
            />
          </FormControl>
        )}

        <FormControl component="fieldset" fullWidth required>
          <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
            {isPatkaTyo ? t("tyokokemus.item.startLabelPatkaTyo") : t("tyokokemus.item.startLabel")}
            <span style={visuallyHidden}> ({t("common.required")})</span>
          </FormLabel>
          <Stack direction="column" spacing={1}>
            <Stack direction={{ handheld: "column", desktop: "row" }} spacing={2}>
              <FormControl fullWidth>
                <InputLabel id={`alkuK-${index}`}>{t("tyokokemus.item.alkuKuukausi")}</InputLabel>
                <Controller
                  name={`items.${index}.alkuKuukausi`}
                  control={control}
                  rules={{ required: t("tyokokemus.item.errors.month_required") as string }}
                  render={({ field, fieldState }) => (
                    <>
                      <Select
                        labelId={`alkuK-${index}`}
                        label={t("tyokokemus.item.alkuKuukausi")}
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(e.target.value)}
                        error={!!fieldState.error}
                      >
                        {kuukaudet.map((m) => (
                          <MenuItem key={m} value={m}>
                            {t(`months.${m}`)}
                          </MenuItem>
                        ))}
                      </Select>
                      {fieldState.error && (
                        <FormHelperText error role="alert">
                          {fieldState.error.message as string}
                        </FormHelperText>
                      )}
                    </>
                  )}
                />
              </FormControl>
              <Controller
                name={`items.${index}.alkuVuosi`}
                control={control}
                rules={{
                  required: t("tyokokemus.item.errors.year_required") as string,
                  pattern: {
                    value: /^\d{4}$/,
                    message: t("opinnot.errors.grad_year_invalid") as string,
                  },
                }}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(e.target.value)}
                    label={t("tyokokemus.item.alkuVuosi")}
                    required
                    fullWidth
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                  />
                )}
              />
            </Stack>

            <Controller
              name={`items.${index}.jatkuuEdelleen`}
              control={control}
              render={({ field }) => (
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={!!field.value}
                      onChange={(e) => field.onChange(e.target.checked)}
                    />
                  }
                  label={
                    isPatkaTyo
                      ? t("tyokokemus.item.continuesPatkaTyo")
                      : t("tyokokemus.item.continues")
                  }
                />
              )}
            />
          </Stack>
        </FormControl>

        {!jatkuuEdelleen && (
          <FormControl component="fieldset" fullWidth required>
            <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
              {isPatkaTyo ? t("tyokokemus.item.endLabelPatkaTyo") : t("tyokokemus.item.endLabel")}
              <span style={visuallyHidden}> ({t("common.required")})</span>
            </FormLabel>
            <Stack direction={{ handheld: "column", desktop: "row" }} spacing={2}>
              <FormControl fullWidth>
                <InputLabel id={`loppuK-${index}`}>{t("tyokokemus.item.loppuKuukausi")}</InputLabel>
                <Controller
                  name={`items.${index}.loppuKuukausi`}
                  control={control}
                  rules={{ required: t("tyokokemus.item.errors.month_required") as string }}
                  render={({ field, fieldState }) => (
                    <>
                      <Select
                        labelId={`loppuK-${index}`}
                        label={t("tyokokemus.item.loppuKuukausi")}
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(e.target.value)}
                        error={!!fieldState.error}
                      >
                        {kuukaudet.map((m) => (
                          <MenuItem key={m} value={m}>
                            {t(`months.${m}`)}
                          </MenuItem>
                        ))}
                      </Select>
                      {fieldState.error && (
                        <FormHelperText error role="alert">
                          {fieldState.error.message as string}
                        </FormHelperText>
                      )}
                    </>
                  )}
                />
              </FormControl>
              <Controller
                name={`items.${index}.loppuVuosi`}
                control={control}
                rules={{
                  required: t("tyokokemus.item.errors.year_required") as string,
                  validate: (v) => {
                    const trimmed = (v ?? "").toString().trim();
                    if (trimmed === "") return true;
                    if (!/^\d{4}$/.test(trimmed))
                      return t("opinnot.errors.grad_year_invalid") as string;
                    const startYearStr = (alkuVuosi ?? "").toString().trim();
                    const startMonthStr = (alkuKuukausi ?? "").toString().trim();
                    const endYearNum = Number(trimmed);
                    const endMonthNum = Number((loppuKuukausi ?? "").toString().trim());
                    const startYearOk = /^\d{4}$/.test(startYearStr);
                    const startMonthNum = Number(startMonthStr);
                    const startMonthOk =
                      Number.isFinite(startMonthNum) && startMonthNum >= 1 && startMonthNum <= 12;
                    const endMonthOk =
                      Number.isFinite(endMonthNum) && endMonthNum >= 1 && endMonthNum <= 12;
                    if (startYearOk && startMonthOk && endMonthOk) {
                      const startYearNum = Number(startYearStr);
                      if (
                        endYearNum < startYearNum ||
                        (endYearNum === startYearNum && endMonthNum < startMonthNum)
                      ) {
                        return t("tyokokemus.item.errors.end_before_start") as string;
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
                    label={t("tyokokemus.item.loppuVuosi")}
                    required
                    fullWidth
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message || " "}
                  />
                )}
              />
            </Stack>
          </FormControl>
        )}

        {isPatkaTyo && (
          <FormControl component="fieldset" fullWidth required>
            <FormLabel component="legend" required sx={{ typography: "h4", mb: 0.5 }}>
              {t("tyokokemus.item.kokonaiskestoLabel")}
              <span style={visuallyHidden}> ({t("common.required")})</span>
            </FormLabel>
            <Typography
              id={`kesto-help-${index}`}
              variant="body2"
              color="text.secondary"
              sx={{ mb: 1.5 }}
            >
              {t("tyokokemus.item.kokonaiskestoHelp")}
            </Typography>
            <Controller
              name={`items.${index}.kokonaiskestoKk`}
              control={control}
              rules={{ required: t("tyokokemus.item.errors.required") as string }}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  value={field.value ?? ""}
                  onChange={(e) => field.onChange(e.target.value)}
                  label={t("tyokokemus.item.kokonaiskestoKk")}
                  required
                  type="number"
                  inputProps={{ min: 1, "aria-describedby": `kesto-help-${index}` }}
                  sx={{ maxWidth: 200 }}
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message}
                />
              )}
            />
          </FormControl>
        )}
      </Stack>
    </EntryCardBase>
  );
}
