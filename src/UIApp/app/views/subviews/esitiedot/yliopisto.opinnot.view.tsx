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
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { OpiskelijaProfiiliInput } from "@ostu/models";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import YliopistoKortti, {
  type YliopistoKorttiForm,
  type YliopistoLomake,
} from "~/components/opinnot/yliopisto.kortti";
import { focusFirstError, shakeErrorElements, type ViewProps } from "~/types/view.props";
import { sanitizeUserInput } from "~/utils/inputSanitization";
import { onkoVuosiAlueella } from "~/utils/yearValidation";

type Koulutus = OpiskelijaProfiiliInput["opinnot"]["koulutukset"][number];

export default function YliopistoOpinnotView({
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
  const initialItems: YliopistoKorttiForm[] = useMemo(() => {
    const uni = (opiskelijaProfiili?.opinnot?.koulutukset ?? []).filter(
      (k): k is Extract<Koulutus, { tyyppi: "yliopisto" }> => k?.tyyppi === "yliopisto",
    );
    return uni.map((k) => ({
      tutkintoTaiPaaine: k.tutkintoTaiPaaine ?? "",
      opintojenTavoite: k.opintojenTavoite ?? "tutkinto",
      valmistui: k.valmistui ? "kylla" : "ei",
      valmistumisvuosi: k.valmistumisvuosi ? String(k.valmistumisvuosi) : undefined,
      aloittamisvuosi: k.aloittamisvuosi ? String(k.aloittamisvuosi) : undefined,
      lopettamisvuosi: k.lopettamisvuosi ? String(k.lopettamisvuosi) : undefined,
      suorituksenOsuus: k.suorituksenOsuus ?? undefined,
      jatkuuEdelleen: !k.valmistui && !k.lopettamisvuosi ? true : undefined,
    }));
  }, [opiskelijaProfiili]);
  const {
    control,
    watch,
    trigger,
    handleSubmit,
    clearErrors,
    formState: { errors },
  } = useForm<YliopistoLomake>({
    mode: "onTouched",
    reValidateMode: "onChange",
    shouldUnregister: true,
    defaultValues: {
      items: initialItems.length > 0 ? initialItems : ([{}] as YliopistoKorttiForm[]),
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const [lastAddedIndex, setLastAddedIndex] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const items = watch("items");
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
    const isValidYear = (v?: string) => !!v && onkoVuosiAlueella(v);
    const viewValid =
      Array.isArray(items) &&
      items.length > 0 &&
      items.every((it: YliopistoKorttiForm | undefined) => {
        if (!it) return false;
        const tavoite = it.opintojenTavoite ?? "tutkinto";
        const fieldOk = !!(it.tutkintoTaiPaaine && it.tutkintoTaiPaaine.trim() !== "");
        if (!fieldOk) return false;
        if (tavoite === "tutkinto") {
          if (it.valmistui === "kylla") {
            return isValidYear(it.valmistumisvuosi);
          }
          if (it.valmistui === "ei") {
            const shareOk = !!it.suorituksenOsuus;
            const startOk = isValidYear(it.aloittamisvuosi);
            let endOk = true;
            let orderOk = true;
            if (!it.jatkuuEdelleen) {
              endOk = isValidYear(it.lopettamisvuosi);
              if (startOk && endOk) {
                const s = Number(it.aloittamisvuosi);
                const e = Number(it.lopettamisvuosi);
                if (e < s) orderOk = false;
              }
            }
            return shareOk && startOk && endOk && orderOk;
          }
          return false;
        }
        const startOk = isValidYear(it.aloittamisvuosi);
        const endOk = isValidYear(it.lopettamisvuosi);
        let orderOk = true;
        if (startOk && endOk) {
          const s = Number(it.aloittamisvuosi);
          const e = Number(it.lopettamisvuosi);
          if (e < s) orderOk = false;
        }
        return startOk && endOk && orderOk;
      });
    onValidityChange?.(viewValid);
  }, [JSON.stringify(items), onValidityChange]);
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
    setOpiskelijaProfiili((prev) => {
      const others = (prev.opinnot.koulutukset ?? []).filter((k) => k?.tyyppi !== "yliopisto");
      const safeItems = Array.isArray(items)
        ? items.filter((it): it is YliopistoKorttiForm => !!it)
        : [];
      const mapped = safeItems
        .filter(
          (it) =>
            it.opintojenTavoite === "kurssit" || it.valmistui === "kylla" || it.valmistui === "ei",
        )
        .map((it: YliopistoKorttiForm) => {
          const tavoite = it.opintojenTavoite ?? "tutkinto";
          if (tavoite === "kurssit") {
            const start = it.aloittamisvuosi ? Number(it.aloittamisvuosi) : null;
            const end = it.lopettamisvuosi ? Number(it.lopettamisvuosi) : null;
            return {
              tyyppi: "yliopisto" as const,
              tutkintoTaiPaaine: sanitizeUserInput(it.tutkintoTaiPaaine ?? ""),
              opintojenTavoite: "kurssit" as const,
              valmistui: false,
              valmistumisvuosi: null,
              aloittamisvuosi: start,
              lopettamisvuosi: end,
              suorituksenOsuus: "alle_puolet" as const,
            };
          }
          const valmistui = it.valmistui === "kylla";
          return {
            tyyppi: "yliopisto" as const,
            tutkintoTaiPaaine: sanitizeUserInput(it.tutkintoTaiPaaine ?? ""),
            opintojenTavoite: "tutkinto" as const,
            valmistui,
            valmistumisvuosi: valmistui
              ? it.valmistumisvuosi
                ? Number(it.valmistumisvuosi)
                : null
              : null,
            aloittamisvuosi: !valmistui
              ? it.aloittamisvuosi
                ? Number(it.aloittamisvuosi)
                : null
              : null,
            lopettamisvuosi:
              !valmistui && !it.jatkuuEdelleen
                ? it.lopettamisvuosi
                  ? Number(it.lopettamisvuosi)
                  : null
                : null,
            suorituksenOsuus: !valmistui ? (it.suorituksenOsuus ?? null) : null,
          };
        });
      return {
        ...prev,
        opinnot: {
          perusKoulu: prev.opinnot.perusKoulu,
          koulutukset: [...others, ...mapped],
        },
        luvatJaKortit: prev.luvatJaKortit,
      };
    });
  }, [JSON.stringify(items)]);
  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Typography variant="subPageTitle" component="h1">
          {t("yliopisto.heading")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          * = {t("common.required")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-line" }}>
          {t("yliopisto.intro1")}
        </Typography>

        <Stack ref={listRef} spacing={2}>
          {fields.map((field, idx) => (
            <YliopistoKortti
              key={field.id}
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
              append({} as YliopistoKorttiForm);
              setLastAddedIndex(newIdx);
              requestAnimationFrame(() => clearErrors(`items.${newIdx}`));
            }}
          >
            {t("yliopisto.add")}
          </Button>
        </div>
      </Stack>
    </Container>
  );
}
