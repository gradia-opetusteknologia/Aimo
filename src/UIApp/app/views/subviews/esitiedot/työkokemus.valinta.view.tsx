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
  Container,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  fieldsetFormControlSx,
  focusFirstError,
  shakeErrorElements,
  type ViewProps,
} from "~/types/view.props";

export default function TyökokemusValintaView({
  onValidityChange,
  triggerValidation,
  onSelectionChange,
  initialHas,
}: Partial<ViewProps> & {
  onSelectionChange?: (has: boolean) => void;
  initialHas?: boolean | null;
}) {
  const { t } = useTranslation();
  const {
    control,
    watch,
    handleSubmit,
    formState: { isValid, errors },
  } = useForm<{
    has?: "kylla" | "ei";
  }>({
    mode: "onTouched",
    reValidateMode: "onChange",
    shouldUnregister: true,
    defaultValues: { has: initialHas == null ? undefined : initialHas ? "kylla" : "ei" },
  });
  const sel = watch("has");
  useEffect(() => {
    onValidityChange?.(isValid);
  }, [isValid, onValidityChange]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: onSelectionChange on vanhemman inline-funktio; ilmoitetaan vain valinnan muuttuessa
  useEffect(() => {
    if (sel) onSelectionChange?.(sel === "kylla");
  }, [sel]);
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
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Typography variant="subPageTitle" component="h1">
          {t("tyokokemus.heading")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          * = {t("common.required")}
        </Typography>
        <FormControl
          component="fieldset"
          {...(!!errors.has && { "data-error-shake": true })}
          sx={fieldsetFormControlSx(!!errors.has)}
          required
          error={!!errors.has}
          aria-describedby="tyokokemus-help"
        >
          <FormLabel component="legend" required sx={{ typography: "h4", mb: 1.5 }}>
            {t("tyokokemus.question")}
            <span style={visuallyHidden}> ({t("common.required")})</span>
          </FormLabel>
          <Typography id="tyokokemus-help" variant="body" color="text.secondary" sx={{ mt: 0.5 }}>
            {t("tyokokemus.help")}
          </Typography>
          <Controller
            name="has"
            control={control}
            rules={{ required: t("tyokokemus.errors.required") as string }}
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
      </Stack>
    </Container>
  );
}
