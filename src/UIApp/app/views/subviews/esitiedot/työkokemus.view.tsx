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

import AddIcon from "@mui/icons-material/Add";
import { Button, Container, Stack, Typography } from "@mui/material";
import type { OpiskelijaProfiiliInput, Tyoaikamuoto } from "@ostu/models";
import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import TyokokemusKortti, {
  type TyokokemusKorttiForm,
  type TyokokemusLomake,
} from "~/components/opinnot/tyokokemus.kortti";
import { focusFirstError, shakeErrorElements, type ViewProps } from "~/types/view.props";
import { sanitizeUserInput } from "~/utils/inputSanitization";

export default function TyökokemusView({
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
  const initialItems: TyokokemusKorttiForm[] = (opiskelijaProfiili?.tyokokemus ?? []).map((r) => ({
    tehtava: r.tehtava ?? "",
    tyonantaja: r.tyonantaja ?? "",
    alkuKuukausi: r.alkuKuukausi ? String(r.alkuKuukausi) : undefined,
    alkuVuosi: r.alkuVuosi ? String(r.alkuVuosi) : undefined,
    loppuKuukausi: r.loppuKuukausi ? String(r.loppuKuukausi) : undefined,
    loppuVuosi: r.loppuVuosi ? String(r.loppuVuosi) : undefined,
    jatkuuEdelleen: r.loppuKuukausi == null && r.loppuVuosi == null,
    isPatkaTyo: !!r.isPatkaTyo,
    tyoaikamuoto: r.tyoaikamuoto ?? undefined,
    kokonaiskestoKk: r.kokonaiskestoKk ? String(r.kokonaiskestoKk) : undefined,
  }));
  const {
    control,
    watch,
    trigger,
    handleSubmit,
    clearErrors,
    formState: { errors },
  } = useForm<TyokokemusLomake>({
    mode: "onTouched",
    reValidateMode: "onChange",
    shouldUnregister: true,
    defaultValues: {
      items: initialItems.length > 0 ? initialItems : ([{}] as TyokokemusKorttiForm[]),
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const items = watch("items");
  const [lastAddedIndex, setLastAddedIndex] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (lastAddedIndex !== null) {
      setLastAddedIndex(null);
      requestAnimationFrame(() => {
        const cards = listRef.current?.children;
        const newCard = cards?.[lastAddedIndex];
        const firstInput = newCard?.querySelector<HTMLElement>("input, select, textarea");
        firstInput?.focus();
      });
    }
  }, [lastAddedIndex]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: JSON.stringify on syvävertailu; watch() voi palauttaa saman mutatoidun viittauksen
  useEffect(() => {
    const arr: TyokokemusKorttiForm[] = Array.isArray(items) ? items : [];
    const allComplete =
      arr.length > 0 &&
      arr.every((it) => {
        const hasTehtava = !!(it?.tehtava && String(it.tehtava).trim() !== "");
        const hasTyonantaja = !!(it?.tyonantaja && String(it.tyonantaja).trim() !== "");
        const hasAlkuK = !!(it?.alkuKuukausi && String(it.alkuKuukausi).trim() !== "");
        const hasAlkuV = !!(it?.alkuVuosi && /^\d{4}$/.test(String(it.alkuVuosi)));
        const jatkuu = !!it?.jatkuuEdelleen;
        const patkaTyo = !!it?.isPatkaTyo;
        const hasTyoaikamuoto =
          patkaTyo || !!(it?.tyoaikamuoto && String(it.tyoaikamuoto).trim() !== "");
        const hasKokonaiskesto =
          !patkaTyo || !!(it?.kokonaiskestoKk && Number(it.kokonaiskestoKk) > 0);
        const baseOk =
          hasTehtava &&
          hasTyonantaja &&
          hasAlkuK &&
          hasAlkuV &&
          hasTyoaikamuoto &&
          hasKokonaiskesto;
        if (jatkuu) {
          return baseOk;
        }
        const hasEndMonth = !!(it?.loppuKuukausi && String(it.loppuKuukausi).trim() !== "");
        const hasEndYear = !!(it?.loppuVuosi && String(it.loppuVuosi).trim() !== "");
        const endYearValid = hasEndYear && /^\d{4}$/.test(String(it.loppuVuosi));
        let endDateOrderOk = true;
        if (hasAlkuK && hasAlkuV && hasEndMonth && endYearValid) {
          const sY = Number(it.alkuVuosi);
          const sM = Number(it.alkuKuukausi);
          const eY = Number(it.loppuVuosi);
          const eM = Number(it.loppuKuukausi);
          if (
            Number.isFinite(sY) &&
            Number.isFinite(sM) &&
            Number.isFinite(eY) &&
            Number.isFinite(eM)
          ) {
            if (eY < sY || (eY === sY && eM < sM)) {
              endDateOrderOk = false;
            }
          }
        }
        return baseOk && hasEndMonth && endYearValid && endDateOrderOk;
      });
    onValidityChange?.(allComplete);
  }, [JSON.stringify(items), fields.length]);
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: JSON.stringify on syvävertailu; watch() voi palauttaa saman mutatoidun viittauksen
  useEffect(() => {
    const mapped = (Array.isArray(items) ? items : []).filter(Boolean).map((it) => {
      const jatkuu = !!it.jatkuuEdelleen;
      const patkaTyo = !!it.isPatkaTyo;
      return {
        tehtava: sanitizeUserInput(it.tehtava ?? ""),
        tyonantaja: sanitizeUserInput(it.tyonantaja ?? ""),
        alkuKuukausi: it.alkuKuukausi ? Number(it.alkuKuukausi) : null,
        alkuVuosi: it.alkuVuosi ? Number(it.alkuVuosi) : null,
        loppuKuukausi: jatkuu ? null : it.loppuKuukausi ? Number(it.loppuKuukausi) : null,
        loppuVuosi: jatkuu ? null : it.loppuVuosi ? Number(it.loppuVuosi) : null,
        isPatkaTyo: patkaTyo,
        tyoaikamuoto: patkaTyo
          ? undefined
          : (it.tyoaikamuoto as Tyoaikamuoto | undefined) || undefined,
        kokonaiskestoKk: patkaTyo && it.kokonaiskestoKk ? Number(it.kokonaiskestoKk) : undefined,
      };
    });
    setOpiskelijaProfiili((prev) => ({ ...prev, tyokokemus: mapped }));
  }, [JSON.stringify(items)]);
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Typography variant="subPageTitle" component="h1">
          {t("tyokokemus.heading")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          * = {t("common.required")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("tyokokemus.formIntro")} {t("common.eiArkaluonteisiaTietoja")}
        </Typography>
        <Stack ref={listRef} spacing={2}>
          {fields.map((f, idx) => (
            <TyokokemusKortti
              key={f.id}
              index={idx}
              control={control}
              watch={watch}
              trigger={trigger}
              onRemove={() => remove(idx)}
              hasError={!!errors.items?.[idx]}
              errorPulseToken={triggerValidation ?? 0}
            />
          ))}
        </Stack>

        <div>
          <Button
            variant="outlined"
            startIcon={<AddIcon />}
            onClick={() => {
              const newIdx = fields.length;
              append({} as TyokokemusKorttiForm);
              setLastAddedIndex(newIdx);
              requestAnimationFrame(() => clearErrors(`items.${newIdx}`));
            }}
          >
            {t("tyokokemus.add")}
          </Button>
        </div>
      </Stack>
    </Container>
  );
}
