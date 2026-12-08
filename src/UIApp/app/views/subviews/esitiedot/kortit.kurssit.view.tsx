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
  Container,
  FormControl,
  FormControlLabel,
  FormLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  LuvatJaKortit,
  type LuvatJaKortitItem,
  MAX_ESITIETO_TEKSTIN_PITUUS,
  type OpiskelijaProfiiliInput,
} from "@ostu/models";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { focusFirstError, shakeErrorElements, type ViewProps } from "~/types/view.props";
import { sanitizeUserInput } from "~/utils/inputSanitization";

type FormShape = {
  items: Array<{
    id: LuvatJaKortit;
    kuvaus?: string;
  }>;
};
export default function LuvatKortitView({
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
  const {
    control,
    watch,
    handleSubmit,
    formState: { isValid },
  } = useForm<FormShape>({
    mode: "onTouched",
    reValidateMode: "onChange",
    shouldUnregister: true,
    defaultValues: {
      items: (opiskelijaProfiili.luvatJaKortit?.items ?? []).map((it: LuvatJaKortitItem) => ({
        id: it.id,
        kuvaus: it.kuvaus,
      })),
    },
  });
  const items = watch("items") ?? [];
  useEffect(() => {
    onValidityChange?.(isValid);
  }, [isValid, onValidityChange]);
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
  const options = (
    LuvatJaKortit as unknown as {
      options: LuvatJaKortit[];
    }
  ).options;
  const optionLabels: Record<LuvatJaKortit, string> = {
    anniskelupassi: "kortit.options.anniskelupassi",
    ensiaputodistus_ea1: "kortit.options.ensiaputodistus_ea1",
    ensiaputodistus_ea2: "kortit.options.ensiaputodistus_ea2",
    hygieniapassi: "kortit.options.hygieniapassi",
    ikarajapassi: "kortit.options.ikarajapassi",
    jarjestyksenvalvojakortti: "kortit.options.jarjestyksenvalvojakortti",
    tulityokortti: "kortit.options.tulityokortti",
    tyoturvallisuuskortti: "kortit.options.tyoturvallisuuskortti",
    muu: "kortit.options.muu",
  } as const;
  // biome-ignore lint/correctness/useExhaustiveDependencies: JSON.stringify on syvävertailu; watch() voi palauttaa saman mutatoidun viittauksen
  useEffect(() => {
    type ItemType = FormShape["items"][number];
    const normalized = (Array.isArray(items) ? items : []).filter(Boolean).map((it: ItemType) => ({
      id: it.id as LuvatJaKortit,
      kuvaus: typeof it.kuvaus === "string" ? sanitizeUserInput(it.kuvaus) : it.kuvaus,
    }));
    setOpiskelijaProfiili((prev) => ({
      ...prev,
      opinnot: prev.opinnot,
      luvatJaKortit: {
        items: normalized,
      },
    }));
  }, [JSON.stringify(items), setOpiskelijaProfiili]);
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Typography variant="subPageTitle" component="h1">
          {t("kortit.heading")}
        </Typography>
        <FormControl component="fieldset" sx={{ width: "100%" }}>
          <FormLabel component="legend">
            <Typography variant="h4">{t("kortit.question")}</Typography>
            <Typography variant="body" color="text.secondary">
              {t("kortit.note")}
            </Typography>
          </FormLabel>
          <Controller
            name="items"
            control={control}
            rules={{
              validate: (v) => {
                type ItemType = FormShape["items"][number];
                const arr = Array.isArray(v) ? v : [];
                const other = arr.find((x: ItemType) => x?.id === "muu");
                return (
                  !other ||
                  (typeof other.kuvaus === "string" && other.kuvaus.trim() !== "") ||
                  (t("opinnot.errors.muu_required") as string)
                );
              },
            }}
            render={({ field, fieldState }) => {
              type ItemType = FormShape["items"][number];
              const arr: ItemType[] = Array.isArray(field.value) ? [...field.value] : [];
              const hasOtherLocal = arr.some((x) => x?.id === "muu");
              const otherIdx = arr.findIndex((x) => x?.id === "muu");
              const otherVal = otherIdx >= 0 ? (arr[otherIdx]?.kuvaus ?? "") : "";
              return (
                <>
                  <Stack spacing={1} sx={{ mt: 1 }}>
                    {options.map((key) => (
                      <FormControlLabel
                        key={key}
                        control={
                          <Checkbox
                            checked={arr.some((x) => x?.id === key)}
                            onChange={(e) => {
                              const next: ItemType[] = Array.isArray(field.value)
                                ? [...field.value]
                                : [];
                              if (e.target.checked) {
                                if (!next.some((x) => x?.id === key)) next.push({ id: key });
                              } else {
                                const idx = next.findIndex((x) => x?.id === key);
                                if (idx >= 0) next.splice(idx, 1);
                              }
                              field.onChange(next);
                            }}
                          />
                        }
                        label={t(optionLabels[key])}
                      />
                    ))}
                  </Stack>

                  {hasOtherLocal && (
                    <TextField
                      {...(!!fieldState.error && { "data-error-shake": true })}
                      value={otherVal}
                      onChange={(e) => {
                        if (otherIdx >= 0) {
                          const next = [...arr];
                          next[otherIdx] = {
                            ...(next[otherIdx] || {}),
                            id: "muu",
                            kuvaus: e.target.value,
                          };
                          field.onChange(next);
                        }
                      }}
                      sx={{ mt: 1, maxWidth: 520 }}
                      fullWidth
                      required
                      label={t("kortit.otherLabel")}
                      slotProps={{
                        input: { inputProps: { maxLength: MAX_ESITIETO_TEKSTIN_PITUUS } },
                      }}
                      error={!!fieldState.error}
                      helperText={fieldState.error?.message || t("common.eiArkaluonteisiaTietoja")}
                      autoFocus
                    />
                  )}
                </>
              );
            }}
          />
        </FormControl>
      </Stack>
    </Container>
  );
}
