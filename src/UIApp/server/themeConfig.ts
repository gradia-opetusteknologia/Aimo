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

/**
 * Teemoituksen validointiapurit. Teema luetaan ja talletetaan nykyään
 * ProcessingAppin tietokantaan (ks. `theme.server.ts` välimuisti ja
 * `themeAdmin.server.ts` tallennus) — tämä moduuli sisältää enää jaetut
 * validointiapurit, ei tiedostonlukua.
 */

/**
 * Tarkistaa, onko arvo kelvollinen heksadesimaaliväri (`#rgb` tai `#rrggbb`).
 * Käytetään teeman väriarvojen validointiin ennen tallennusta.
 */
export function isHexColor(value: string): boolean {
  return /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(value);
}
