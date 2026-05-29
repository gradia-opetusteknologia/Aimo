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

export type VuodenTarkistusAsetukset = {
  min?: number;
  max?: number;
  allowEmpty?: boolean;
};
export function jasennaVuosi(value: string | number | null | undefined): number | null {
  const str = String(value ?? "").trim();
  if (!str) return null;
  if (!/^\d{4}$/.test(str)) return Number.NaN;
  const year = Number(str);
  return Number.isFinite(year) ? year : Number.NaN;
}
export function onkoVuosiAlueella(
  value: string | number | null | undefined,
  options?: VuodenTarkistusAsetukset,
): boolean {
  const { min = 1960, max = new Date().getFullYear() + 1, allowEmpty = false } = options ?? {};
  const parsed = jasennaVuosi(value);
  if (parsed === null) return allowEmpty;
  if (Number.isNaN(parsed)) return false;
  return parsed >= min && parsed <= max;
}
