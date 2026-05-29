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

export const korttiLabelit: Record<string, string> = {
  anniskelupassi: "kortit.options.anniskelupassi",
  ensiaputodistus_ea1: "kortit.options.ensiaputodistus_ea1",
  ensiaputodistus_ea2: "kortit.options.ensiaputodistus_ea2",
  hygieniapassi: "kortit.options.hygieniapassi",
  ikarajapassi: "kortit.options.ikarajapassi",
  jarjestyksenvalvojakortti: "kortit.options.jarjestyksenvalvojakortti",
  tulityokortti: "kortit.options.tulityokortti",
  tyoturvallisuuskortti: "kortit.options.tyoturvallisuuskortti",
  muu: "kortit.options.muu",
};
export const korttiJarjestys: string[] = Object.keys(korttiLabelit);
