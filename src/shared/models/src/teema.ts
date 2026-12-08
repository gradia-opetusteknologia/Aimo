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

import { z } from "zod";

/**
 * Teemoituksen (värit + logot) tiedonsiirtomalli UIAppin ja ProcessingAppin
 * välillä. Korvaa aiemman `teema.json`-tiedostolähteen:
 * sisältö talletetaan ProcessingAppin tietokantaan ja kuvat binäärinä (bytea),
 * mutta JSON-rajapinnassa kuvat kulkevat base64-koodattuna + mime-tyyppinä.
 *
 * Mallit ovat rakenteellisia; värien hex-validointi ja kuvien mime/koko-
 * tarkistus tehdään UIAppin tallennuspolussa (`UIApp/server/themeAdmin.server`),
 * samaan tapaan kuin saavutettavuusselosteen HTML sanitoidaan UIAppissa ennen
 * tallennusta.
 */

/** Teeman kuvapaikat. */
export const TEEMA_ASSET_SLOTS = ["topbar", "report", "favicon"] as const;
export type TeemaAssetSlot = (typeof TEEMA_ASSET_SLOTS)[number];

/** Sallitut mime-tyypit kuvapaikoittain (defense-in-depth UIAppin lisäksi). */
export const TEEMA_ALLOWED_MIME: Record<TeemaAssetSlot, readonly string[]> = {
  topbar: ["image/png", "image/svg+xml"],
  report: ["image/png", "image/svg+xml"],
  favicon: ["image/x-icon", "image/vnd.microsoft.icon", "image/png"],
};

/** Kuvan enimmäiskoko tavuina kuvapaikoittain. */
export const TEEMA_MAX_ASSET_BYTES: Record<TeemaAssetSlot, number> = {
  topbar: 512 * 1024,
  report: 512 * 1024,
  favicon: 100 * 1024,
};

/**
 * Teeman väriarvot. Kukin on hex-väri (`#rgb`/`#rrggbb`) tai `null`, jolloin
 * kyseinen ylikirjoitus ei ole käytössä ja sovellus käyttää sisäänrakennettua
 * oletusta. Hex-muodon tarkistus tehdään UIAppissa.
 */
export const TeemaColors = z.object({
  primaryColor: z.string().nullable(),
  topBarBackgroundColor: z.string().nullable(),
  topBarTextColor: z.string().nullable(),
  pageBackground: z.string().nullable(),
});
export type TeemaColors = z.infer<typeof TeemaColors>;

/** Yksittäinen kuva luettaessa: base64-sisältö + mime-tyyppi. */
export const TeemaAsset = z.object({
  mime: z.string(),
  dataBase64: z.string(),
});
export type TeemaAsset = z.infer<typeof TeemaAsset>;

/**
 * Teema luettaessa (ProcessingApp -> UIApp). Kuvat ovat `TeemaAsset | null`
 * (null = ei mukautettua kuvaa kyseisessä paikassa).
 */
export const Teema = z.object({
  colors: TeemaColors,
  logo: z.object({
    topbar: TeemaAsset.nullable(),
    report: TeemaAsset.nullable(),
    favicon: TeemaAsset.nullable(),
  }),
});
export type Teema = z.infer<typeof Teema>;

/**
 * Yksittäisen kuvapaikan päivitystoiminto tallennettaessa:
 *  - `keep`   → älä koske olemassa olevaan kuvaan (ei lähetetä binääriä turhaan)
 *  - `remove` → poista kuva (sarake nulliksi)
 *  - `set`    → aseta uusi kuva (base64 + mime)
 */
export const TeemaAssetAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("keep") }),
  z.object({ action: z.literal("remove") }),
  z.object({ action: z.literal("set"), mime: z.string(), dataBase64: z.string() }),
]);
export type TeemaAssetAction = z.infer<typeof TeemaAssetAction>;

/**
 * Teeman tallennuspyyntö (UIApp -> ProcessingApp). Värit annetaan aina täytenä
 * joukkona (null = tyhjennä), kuvat per kuvapaikan toiminto.
 */
export const TeemaUpdate = z.object({
  colors: TeemaColors,
  logo: z.object({
    topbar: TeemaAssetAction,
    report: TeemaAssetAction,
    favicon: TeemaAssetAction,
  }),
});
export type TeemaUpdate = z.infer<typeof TeemaUpdate>;

/** Tyhjä teema (ei ylikirjoituksia) – paluuarvo kun riviä ei ole DB:ssä. */
export const EMPTY_TEEMA: Teema = {
  colors: {
    primaryColor: null,
    topBarBackgroundColor: null,
    topBarTextColor: null,
    pageBackground: null,
  },
  logo: { topbar: null, report: null, favicon: null },
};
