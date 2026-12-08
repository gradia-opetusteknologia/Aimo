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

import type { SxProps } from "@mui/material";
import type { Theme } from "@mui/material/styles";

const SHAKE_FRAMES: Keyframe[] = [
  { transform: "translateX(0)" },
  { transform: "translateX(-3px)" },
  { transform: "translateX(3px)" },
  { transform: "translateX(-2px)" },
  { transform: "translateX(2px)" },
  { transform: "translateX(0)" },
];
export function shakeErrorElements() {
  document.querySelectorAll<HTMLElement>("[data-error-shake]").forEach((el) => {
    el.animate(SHAKE_FRAMES, { duration: 300, easing: "ease-in-out" });
  });
}
export const fieldsetResetSx: SxProps<Theme> = {
  border: "none",
  m: 0,
  p: 0,
  minInlineSize: 0,
  "& > legend": {
    float: "left",
    width: "100%",
  },
  "& > legend + *": {
    clear: "both",
  },
};
export function errorOutlineSx(hasError: boolean): SxProps<Theme> | false {
  return (
    hasError && {
      border: "1.5px solid",
      borderColor: "error.main",
      borderRadius: 2,
      p: 1.5,
    }
  );
}
export function fieldsetFormControlSx(hasError: boolean): SxProps<Theme> {
  return [{ width: "100%" }, fieldsetResetSx, errorOutlineSx(hasError)] as SxProps<Theme>;
}
export function focusFirstError() {
  const firstError = document.querySelector<HTMLElement>(".Mui-error");
  if (!firstError) return;
  const container = firstError.closest<HTMLElement>("fieldset, .MuiFormControl-root") || firstError;
  const focusable = container.querySelector<HTMLElement>(
    'input:not([type="hidden"]), select, textarea',
  );
  if (focusable) {
    focusable.focus({ preventScroll: true });
    focusable.scrollIntoView({ behavior: "smooth", block: "center" });
  } else {
    firstError.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}
export interface ViewProps {
  onStart?: () => void;
  onValidityChange?: (valid: boolean) => void;
  triggerValidation?: number;
}

import type { OpiskelijaProfiiliInput } from "@ostu/models";

export type Updater<T> = (value: T | ((prev: T) => T)) => void;
export interface ProfileContextProps {
  opiskelijaProfiili: OpiskelijaProfiiliInput;
  setOpiskelijaProfiili?: Updater<OpiskelijaProfiiliInput>;
}
export interface TutkintoContextProps {
  tutkintoId: number | null;
  tutkintoName?: string;
  /** Valitun osaamisalan lokalisoitu nimi, jos osaamisala valittu. */
  osaamisalaName?: string;
  /** Valitun tutkintonimikkeen lokalisoitu nimi, jos nimike valittu. */
  tutkintonimikeName?: string;
}
export interface YhteenvetoViewProps extends ViewProps, TutkintoContextProps, ProfileContextProps {}
