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
  Radio,
  RadioGroup,
  Stack,
  TextField,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import {
  MAX_ESITIETO_TEKSTIN_PITUUS,
  type SuorituksenOsuus as SuorituksenOsuusType,
} from "@ostu/models";
import { useEffect, useRef } from "react";
import { type Control, Controller, type UseFormTrigger, type UseFormWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import EntryCardBase from "~/components/opinnot/entry.card.base";
import { onkoVuosiAlueella } from "~/utils/yearValidation";

export type AmmattikorkeaKorttiForm = {
  tutkintoTaiPaaine?: string;
  opintojenTavoite?: "tutkinto" | "kurssit";
  valmistui?: "kylla" | "ei";
  valmistumisvuosi?: string;
  aloittamisvuosi?: string;
  lopettamisvuosi?: string;
  suorituksenOsuus?: SuorituksenOsuusType;
  jatkuuEdelleen?: boolean;
};
export type AmmattikorkeaLomake = {
  items: AmmattikorkeaKorttiForm[];
};
export default function AmmattikorkeaKortti({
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
  control: Control<AmmattikorkeaLomake>;
  watch: UseFormWatch<AmmattikorkeaLomake>;
  onRemove?: () => void;
  trigger?: UseFormTrigger<AmmattikorkeaLomake>;
  autoFocus?: boolean;
  hasError?: boolean;
  errorPulseToken?: number;
}) {
  const { t } = useTranslation();
  const tavoite = watch(`items.${index}.opintojenTavoite`);
  const valmistui = watch(`items.${index}.valmistui`);
  const aloittamisvuosi = watch(`items.${index}.aloittamisvuosi`);
  const jatkuuEdelleen = watch(`items.${index}.jatkuuEdelleen`);
  const showDegreeSection = tavoite === "tutkinto";
  const showValmistumisvuosi = showDegreeSection && valmistui === "kylla";
  const showPartialFields = showDegreeSection && valmistui === "ei";
  const yearValidator = (value?: string) => {
    if (value == null || String(value).trim() === "")
      return t("yliopisto.item.errors.year_required") as string;
    const ok = onkoVuosiAlueella(String(value));
    return ok || (t("yliopisto.item.errors.year_invalid") as string);
  };
  const prevAloittamisvuosi = useRef(aloittamisvuosi);
  useEffect(() => {
    if (prevAloittamisvuosi.current === aloittamisvuosi) {
      return;
    }
    prevAloittamisvuosi.current = aloittamisvuosi;
    if (trigger) trigger(`items.${index}.lopettamisvuosi`);
  }, [aloittamisvuosi, trigger, index]);
  const prevJatkuu = useRef(jatkuuEdelleen);
  useEffect(() => {
    const was = !!prevJatkuu.current;
    prevJatkuu.current = jatkuuEdelleen;
    if (was && !jatkuuEdelleen && trigger) {
      trigger(`items.${index}.lopettamisvuosi`);
    }
  }, [jatkuuEdelleen, trigger, index]);
  return (
    <EntryCardBase
      index={index}
      titleKey="ammattikorkea.item.title"
      labelIndexKey="ammattikorkea.item.label_index"
      removeLabelKey="ammattikorkea.item.remove"
      onRemove={onRemove}
      hasError={hasError}
      errorPulseToken={errorPulseToken}
    >
      <Stack spacing={2}>
        <Controller
          name={`items.${index}.tutkintoTaiPaaine`}
          control={control}
          rules={{ required: t("yliopisto.item.errors.required") as string }}
          render={({ field, fieldState }) => (
            <TextField
              {...field}
              value={field.value ?? ""}
              onChange={(e) => field.onChange(e.target.value)}
              fullWidth
              required
              label={t("ammattikorkea.item.field_name")}
              slotProps={{ input: { inputProps: { maxLength: MAX_ESITIETO_TEKSTIN_PITUUS } } }}
              error={!!fieldState.error}
              helperText={fieldState.error?.message || " "}
              autoFocus={autoFocus}
            />
          )}
        />

        <FormControl component="fieldset" required>
          <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
            {t("ammattikorkea.item.goalLabel")}
            <span style={visuallyHidden}> ({t("common.required")})</span>
          </FormLabel>
          <Controller
            name={`items.${index}.opintojenTavoite`}
            control={control}
            rules={{ required: t("ammattikorkea.item.errors.goal_required") as string }}
            render={({ field, fieldState }) => (
              <>
                <RadioGroup
                  aria-required="true"
                  value={field.value ?? ""}
                  onChange={(_, v) => field.onChange(v)}
                >
                  <FormControlLabel
                    value="tutkinto"
                    control={<Radio />}
                    label={t("ammattikorkea.item.goal_options.tutkinto")}
                  />
                  <FormControlLabel
                    value="kurssit"
                    control={<Radio />}
                    label={t("ammattikorkea.item.goal_options.kurssit")}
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

        {showDegreeSection && (
          <FormControl component="fieldset" required>
            <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
              {t("ammattikorkea.item.graduatedQ")}
              <span style={visuallyHidden}> ({t("common.required")})</span>
            </FormLabel>
            <Controller
              name={`items.${index}.valmistui`}
              control={control}
              rules={{ required: t("ammattikorkea.item.errors.graduated_required") as string }}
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
        )}

        {showValmistumisvuosi && (
          <Controller
            name={`items.${index}.valmistumisvuosi`}
            control={control}
            rules={{ validate: (v) => yearValidator(v) }}
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                value={field.value ?? ""}
                onChange={(e) => field.onChange(e.target.value)}
                label={t("yliopisto.item.gradYear")}
                required
                fullWidth
                slotProps={{ input: { inputProps: { maxLength: 4 } } }}
                error={!!fieldState.error}
                helperText={fieldState.error?.message || " "}
              />
            )}
          />
        )}

        {showPartialFields && (
          <>
            <FormControl component="fieldset" required>
              <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
                {t("ammattikorkea.item.progressQ")}
                <span style={visuallyHidden}> ({t("common.required")})</span>
              </FormLabel>
              <Controller
                name={`items.${index}.suorituksenOsuus`}
                control={control}
                rules={{ required: t("ammattikorkea.item.errors.share_required") as string }}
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
                        label={t("yliopisto.item.share.alle_puolet")}
                      />
                      <FormControlLabel
                        value="noin_puolet"
                        control={<Radio />}
                        label={t("yliopisto.item.share.noin_puolet")}
                      />
                      <FormControlLabel
                        value="yli_puolet"
                        control={<Radio />}
                        label={t("yliopisto.item.share.yli_puolet")}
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
                name={`items.${index}.aloittamisvuosi`}
                control={control}
                rules={{ validate: (v) => yearValidator(v) }}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(e.target.value)}
                    label={t("yliopisto.item.startYear")}
                    required
                    fullWidth
                    slotProps={{ input: { inputProps: { maxLength: 4 } } }}
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                  />
                )}
              />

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
                    label={t("ammattikorkea.item.continues")}
                  />
                )}
              />

              {!jatkuuEdelleen && (
                <Controller
                  name={`items.${index}.lopettamisvuosi`}
                  control={control}
                  rules={{
                    validate: (v) => {
                      const trimmed = (v ?? "").toString().trim();
                      if (trimmed === "") return t("yliopisto.item.errors.year_required") as string;
                      if (!onkoVuosiAlueella(trimmed))
                        return t("yliopisto.item.errors.year_invalid") as string;
                      const startStr = (aloittamisvuosi ?? "").toString().trim();
                      if (onkoVuosiAlueella(startStr)) {
                        const endNum = Number(trimmed);
                        const startNum = Number(startStr);
                        if (endNum < startNum) {
                          return t("yliopisto.item.errors.end_before_start") as string;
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
                      label={t("yliopisto.item.endYear")}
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

        {tavoite === "kurssit" && (
          <Stack direction="column" spacing={2}>
            <Controller
              name={`items.${index}.aloittamisvuosi`}
              control={control}
              rules={{ validate: (v) => yearValidator(v) }}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  value={field.value ?? ""}
                  onChange={(e) => field.onChange(e.target.value)}
                  label={t("yliopisto.item.startYear")}
                  required
                  fullWidth
                  slotProps={{ input: { inputProps: { maxLength: 4 } } }}
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message || " "}
                />
              )}
            />

            <Controller
              name={`items.${index}.lopettamisvuosi`}
              control={control}
              rules={{
                validate: (v) => {
                  const trimmed = (v ?? "").toString().trim();
                  if (!trimmed) return t("ammattikorkea.item.errors.year_required") as string;
                  if (!onkoVuosiAlueella(trimmed))
                    return t("ammattikorkea.item.errors.year_invalid") as string;
                  const startStr = (aloittamisvuosi ?? "").toString().trim();
                  if (onkoVuosiAlueella(startStr)) {
                    const endNum = Number(trimmed);
                    const startNum = Number(startStr);
                    if (endNum < startNum) {
                      return t("ammattikorkea.item.errors.end_before_start") as string;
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
                  label={t("yliopisto.item.endYearOptional")}
                  required
                  fullWidth
                  slotProps={{ input: { inputProps: { maxLength: 4 } } }}
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message || " "}
                />
              )}
            />
          </Stack>
        )}
      </Stack>
    </EntryCardBase>
  );
}
