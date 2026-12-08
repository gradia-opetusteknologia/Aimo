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
import { Kieli } from "./language";

/**
 * Keskeneräisen istunnon vaihe. Esitietolomakkeen täyttövaihe tai käynnissä
 * oleva haastattelu. Vaihe `haastattelu` lukitsee esitietolomakkeen.
 */
export const IstunnonVaihe = z.enum(["esitietolomake", "haastattelu"]);
export type IstunnonVaihe = z.infer<typeof IstunnonVaihe>;

/**
 * Keskeneräisen istunnon tila. Tallennetaan korkeintaan yksi rivi per käyttäjä.
 *
 * `esitietolomake`, `suunnitelma`, `historia` ja `tunnistetutOsaamiset` ovat
 * vapaamuotoista JSON-sisältöä, koska esitietolomake voi olla keskeneräinen
 * (luonnos) ja LangGraph-tilan rakenne elää toteutuksen mukana. UI tyypittää
 * `esitietolomake`-kentän `OpiskelijaProfiiliInput`-muotoon.
 */
export const IstunnonTila = z.object({
  omistajaAimoUserId: z.string(),
  /** LangGraph-säikeen tunniste; asetetaan vasta haastattelun alkaessa. */
  threadId: z.string().nullable(),
  vaihe: IstunnonVaihe,
  kieli: Kieli,
  /** Valittu tutkinto (peruste) Omat tiedot -korttia varten. */
  tutkintoId: z.number().int().nullable().optional(),
  /** Valittu profiili (surrogaattitunniste); ratkaisee käytettävän konfiguraation. */
  profiiliId: z.number().int().nullable().optional(),
  /** Valittu osaamisala, jos valittu. */
  osaamisalaKoodi: z.string().nullable().optional(),
  /** Valittu tutkintonimike, jos valittu. Ajaa osaamisalavalinnan. */
  tutkintonimikeKoodi: z.string().nullable().optional(),
  /**
   * Esitietolomakkeen viimeksi avoinna ollut sivu. `View`-enumin nimi
   * merkkijonona (esim. `"LuvatKortit"`), jotta luonnoksesta jatkaminen vie
   * oikeaan vaiheeseen.
   */
  esitietolomakeSivu: z.string().nullable().optional(),
  esitietolomake: z.unknown().nullable().optional(),
  suunnitelma: z.unknown().nullable().optional(),
  historia: z.unknown().nullable().optional(),
  tunnistetutOsaamiset: z.unknown().nullable().optional(),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type IstunnonTila = z.infer<typeof IstunnonTila>;

/**
 * UIApp:n `PUT /api/internal/istunnot/oma` -upsert-pyynnön runko. Omistaja ja
 * versionhallinta luetaan otsakkeista, joten ne eivät kuulu runkoon.
 */
export const IstunnonTilaUpsertRequest = z.object({
  vaihe: IstunnonVaihe,
  kieli: Kieli,
  tutkintoId: z.number().int().nullable().optional(),
  profiiliId: z.number().int().nullable().optional(),
  osaamisalaKoodi: z.string().nullable().optional(),
  /** Valittu tutkintonimike, jos valittu. */
  tutkintonimikeKoodi: z.string().nullable().optional(),
  /** Esitietolomakkeen viimeksi avoinna ollut sivu (`View`-enumin nimi). */
  esitietolomakeSivu: z.string().nullable().optional(),
  esitietolomake: z.unknown().nullable().optional(),
  suunnitelma: z.unknown().nullable().optional(),
  historia: z.unknown().nullable().optional(),
  tunnistetutOsaamiset: z.unknown().nullable().optional(),
  /** Optimistinen lukko; odotettu nykyinen versio. */
  version: z.number().int().optional(),
  /**
   * Tämä tallennus aloittaa uuden kyselyn ja korvaa käyttäjän aiemman
   * luonnoksen. Koska istuntoja on yksi per käyttäjä, korvaava kysely
   * kirjoittuu samaan riviin, eikä palvelin muuten erota sitä käynnissä olevan
   * luonnoksen päivityksestä.
   *
   * Lippu ohittaa kieli- ja versiolukon: kyselyn kieli lukitaan aloitushetkellä
   * *kyseiselle* luonnokselle, ja korvaava kysely on uusi luonnos, joten se saa
   * uuden kielen. Ilman tätä eri kielellä aloitettu vanha luonnos estäisi uuden
   * kyselyn tallennuksen pysyvästi.
   *
   * UIApp asettaa lipun vain siihen asti, kunnes uuden kyselyn ensimmäinen
   * tallennus on mennyt läpi — sen jälkeen lukot ovat taas voimassa.
   */
  uusiKysely: z.boolean().optional(),
});
export type IstunnonTilaUpsertRequest = z.infer<typeof IstunnonTilaUpsertRequest>;

/** `GET /api/internal/istunnot/oma` -vastaus tai `null`, kun istuntoa ei ole. */
export const IstunnonTilaResponse = IstunnonTila.nullable();
export type IstunnonTilaResponse = z.infer<typeof IstunnonTilaResponse>;
