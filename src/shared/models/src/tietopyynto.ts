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
 * Pääkäyttäjän GDPR-tietopyynnön jaetut tyypit. Raportti kattaa käyttäjän omat
 * henkilötiedot (opiskelijan näkökulma); pääkäyttäjätoimintojen audit-lokit on
 * rajattu pois. PDF-binäärit jätetään pois — tallennetut kieliversiot
 * ilmoitetaan vain olemassaolomerkintöinä.
 */

import type { Kieli } from "./language";

/** `aimo_users`-rivin perustiedot (identiteetti + kieliasetukset). */
export interface TietopyyntoKayttajaPerustiedot {
  aimoUserId: string;
  entraOid: string;
  entraUpn: string | null;
  uiKieli: Kieli | null;
  kyselyKieli: Kieli | null;
  /** ISO 8601 -aikaleima. */
  createdAt: string;
  /** ISO 8601 -aikaleima. */
  lastSeenAt: string;
}

/** Keskeneräinen istunto (`istunnon_tila`) koko sisältöineen. */
export interface TietopyyntoIstunto {
  threadId: string | null;
  vaihe: string;
  kieli: string;
  tutkintoId: number | null;
  profiiliId: number | null;
  osaamisalaKoodi: string | null;
  /** Opiskelijan valitsema tutkintonimike (koodiarvo). */
  tutkintonimikeKoodi: string | null;
  esitietolomakeSivu: string | null;
  esitietolomake: unknown;
  suunnitelma: unknown;
  historia: unknown;
  tunnistetutOsaamiset: unknown;
  /**
   * Hylätyt viestit, jotka ovat vain haastattelun välitilassa (LangGraph-
   * checkpointer): ne eivät päädy `historia`-kenttään eivätkä raporttiin, ja ne
   * poistuvat raportin valmistuessa, istunnon nollauksessa tai viimeistään
   * siivousajossa. `null`, jos välitilaa ei voitu lukea.
   */
  hylatytViestit: TietopyyntoHylattyViesti[] | null;
  version: number;
  /** ISO 8601 -aikaleima. */
  createdAt: string;
  /** ISO 8601 -aikaleima. */
  updatedAt: string;
}

/** Yksi haastattelussa hylätty käyttäjän viesti. */
export interface TietopyyntoHylattyViesti {
  /** ISO 8601 -aikaleima. */
  date: string;
  aihe: string;
  viesti: string;
}

/** Valmis raportti (`raportit`); PDF:t vain kieliversioiden listana. */
export interface TietopyyntoRaportti {
  id: number;
  kohdeTutkintoId: number;
  kohdeOsaamisalaKoodi: string | null;
  alkuperainenKieli: string;
  raporttiData: unknown;
  /** Mistä kielistä on tallennettu PDF (itse binääri jätetty pois). */
  pdfKielet: Kieli[];
  /** ISO 8601 -aikaleima. */
  valmistunutAt: string;
}

/**
 * Käyttäjäprofiiliin muistetut esitiedot (`kayttajan_esitiedot`), joilla
 * seuraava kysely esitäytetään. Erillinen `keskenerainenIstunto`sta, koska se
 * säilyy raportin valmistumisen jälkeenkin.
 */
export interface TietopyyntoMuistetutEsitiedot {
  /** `OpiskelijaProfiili` sellaisenaan (ilman `liittyyTutkintoon`-merkintöjä). */
  esitiedot: unknown;
  tutkintoId: number | null;
  skeemaVersio: number;
  /** ISO 8601 -aikaleima. */
  paivitettyAt: string;
}

/** Aktiivisen istunnon haastatteluanalytiikka (`thread_id`-linkitettynä). */
export interface TietopyyntoAnalytiikka {
  threadId: string;
  /** `haastattelu_analytiikka`-rivi sellaisenaan, tai null jos ei vielä luotu. */
  haastattelu: Record<string, unknown> | null;
  /** `tunnistustulokset`-rivit kyseiselle säikeelle. */
  tunnistustulokset: Record<string, unknown>[];
}

/** Yhden käyttäjän kootut henkilötiedot. */
export interface TietopyyntoKayttaja {
  kayttaja: TietopyyntoKayttajaPerustiedot;
  /** Keskeneräinen istunto tai null. */
  keskenerainenIstunto: TietopyyntoIstunto | null;
  /** Profiiliin muistetut esitiedot tai null. */
  muistetutEsitiedot: TietopyyntoMuistetutEsitiedot | null;
  /** Valmis raportti tai null. */
  raportti: TietopyyntoRaportti | null;
  /** Aktiivisen istunnon analytiikka tai null. */
  analytiikka: TietopyyntoAnalytiikka | null;
}

/** Pääkäyttäjän GDPR-tietopyynnön vastaus. */
export interface TietopyyntoVastaus {
  /** Pyynnössä käytetty tunniste (EntraOid tai EntraUpn). */
  tunniste: string;
  /** Vastauksen muodostushetki, ISO 8601. */
  haettuAt: string;
  /** Löytyneet käyttäjät (yleensä 0 tai 1; UPN ei ole uniikki). */
  kayttajat: TietopyyntoKayttaja[];
  /** Selittävät rajaukset: mitä raportti ei kata. */
  rajoitukset: string[];
}
