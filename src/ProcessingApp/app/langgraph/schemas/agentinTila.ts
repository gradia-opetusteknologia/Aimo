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

import { Annotation } from "@langchain/langgraph";
import type {
  Kieli as SharedKieli,
  OpiskelijaKoulutus as SharedOpiskelijaKoulutus,
  OpiskelijaLuvatJaKortit as SharedOpiskelijaLuvatJaKortit,
  OpiskelijaProfiili as SharedOpiskelijaProfiili,
  OpiskelijaTyokokemus as SharedOpiskelijaTyokokemus,
  RaporttiData as SharedRaporttiData,
  VastauksenIntentio as SharedVastauksenIntentio,
  ViestinRooli as SharedViestinRooli,
  ViestinTila as SharedViestinTila,
} from "@ostu/models";
import {
  annotAppendWithDefault,
  annotReplaceWith,
  annotUniqueAppendWithDefault,
} from "./reducerHelpers";

export interface Aihe {
  id?: string;

  key?: string;
  nimi: string;
  kuvaus: string;
  kysymysAiheita?: string[];
  [key: string]: unknown;
}

export type Kieli = SharedKieli;

export type KeskustelunTila = SharedViestinTila;

export type OpiskelijaKoulutus = SharedOpiskelijaKoulutus;
export type OpiskelijaTyokokemus = SharedOpiskelijaTyokokemus;
export type OpiskelijaLuvatJaKortit = SharedOpiskelijaLuvatJaKortit;
export type OpiskelijaProfiili = SharedOpiskelijaProfiili;
export type RaporttiData = SharedRaporttiData;

export interface KeskusteluMerkinta {
  id: string;
  date: Date;
  role: SharedViestinRooli;
  aihe: string;
  viesti: string;
  status: SharedViestinTila;
}

export const AgentinTila = Annotation.Root({
  aiheet: annotReplaceWith<Aihe[]>(() => []),
  nykyinenAiheIndeksi: annotReplaceWith<number>(() => 0),
  keskusteluHistoria: annotAppendWithDefault<KeskusteluMerkinta>(() => []),

  hiddenMessageIds: annotUniqueAppendWithDefault<string>(
    (id) => id,
    () => [],
  ),
  keskustelunTila: annotReplaceWith<KeskustelunTila>(() => "uusi_aihe"),

  kieli: annotReplaceWith<Kieli | null>(() => null),
  kieliPrompt: annotReplaceWith<string | null>(() => null),

  threadId: annotReplaceWith<string>(() => ""),

  entry: annotReplaceWith<string>(() => ""),
  viimeisinAnalyysi: annotReplaceWith<string>(() => ""),

  viimeisinIntentti: annotReplaceWith<SharedVastauksenIntentio | "">(() => ""),
  seuraavaKysymysTyyppi: annotReplaceWith<"new" | "follow_up" | null>(() => null),
  followUpStreak: annotReplaceWith<number>(() => 0),
  kysymysKetjuPituus: annotReplaceWith<number>(() => 0),

  kayttajanKysymysKetjuPituus: annotReplaceWith<number>(() => 0),

  paatasonKysymyslaskuri: annotReplaceWith<number>(() => 0),
  raportti: annotReplaceWith<RaporttiData | null>(() => null),
  /**
   * Perusteen (tutkinnon) id. Säilytetään analytiikan ja raportin
   * ryhmittelyä varten (historiallinen snapshot peruste-tasolla).
   */
  tutkintoId: annotReplaceWith<number | null>(() => null),
  /**
   * Profiilin surrogaattitunniste. Ratkaisee ajonaikaisen konfiguraation
   * (tutkinto + TOTSU + osaamisala-/osa-/nimikevalinnat) lukupolun
   * (`getTutkintoDetails*` ottaa tämän id:n).
   */
  profiiliId: annotReplaceWith<number | null>(() => null),
  tutkinnonNimi: annotReplaceWith<string>(() => ""),

  /**
   * Opiskelijan valitseman osaamisalan koodiarvo (`osaamisala`-koodisto,
   * esim. `"1797"`), tai `null` kun tutkinnolla ei ole osaamisaloja tai
   * opiskelija valitsi "Ei vielä valittu". Suunnitelma-noodi käyttää tätä
   * rajatakseen käsiteltävät tutkinnon osat, kysymyksenmuodostus saa
   * lokalisoidun osaamisalan nimen kontekstina, ja raportti-noodi liittää
   * sen otsikkoon.
   */
  osaamisalaKoodi: annotReplaceWith<string | null>(() => null),
  /**
   * Opiskelijan valitseman tutkintonimikkeen koodiarvo, tai `null`.
   * Ei vaikuta sisällön karsintaan (se tehdään osaamisalan kautta), vaan
   * kulkee raporttinoodille näytettäväksi valitun nimikkeen nimenä.
   */
  tutkintonimikeKoodi: annotReplaceWith<string | null>(() => null),
  /**
   * Osaamisalan lokalisoitu nimi (`LocalizedString`, valitun kielen
   * resolvoinnin jälkeen). Asetetaan suunnitelma-noodissa kun
   * `osaamisalaKoodi` on tunnettu ja löytyy perusteen `osaamisalat`-
   * listalta. Käytetään prompteissa luettavan kontekstin antamiseksi
   * LLM:lle.
   */
  osaamisalaNimi: annotReplaceWith<string>(() => ""),
  /**
   * Tutkintonimike (esim. *Tarjoilija*, *Kokki*) jos osaamisalalla on
   * `tutkintonimike`-kytkös perusteen `tutkintonimikkeet`-listalta
   * (`osaamisalaArvo` täytetty). Jos kytkös puuttuu, kenttä
   * jää tyhjäksi ja raportissa näytetään pelkän osaamisalan nimi.
   */
  osaamisalaTutkintonimike: annotReplaceWith<string>(() => ""),
  /**
   * Perusteen osaamisalojen nimet silloin kun tutkinnolla **on**
   * osaamisaloja mutta opiskelija valitsi "Ei vielä valittu". Asetetaan
   * suunnitelma-noodissa. Kysymyksenmuodostus kertoo listan LLM:lle, jotta
   * botti tietää valinnan olevan tekemättä eikä kohdista kysymyksiä yhteen
   * alaan. Tyhjä lista tarkoittaa, että osaamisala on valittu tai
   * tutkinnolla ei ole osaamisaloja.
   */
  osaamisalaVaihtoehdot: annotReplaceWith<string[]>(() => []),

  tutkinnonYhteenveto: annotReplaceWith<string>(() => ""),
  /**
   * ePerusteiden yleiskuvaus siitä, mitä tutkinnon suorittanut osaa
   * (`suorittaneenOsaaminen`), pelkkätekstinä haastattelun kielellä. Kuvaus
   * koskee koko tutkintoa, ei valittua osaamisalaa. Asetetaan suunnitelma-
   * noodissa; tyhjä merkkijono tarkoittaa, ettei peruste sisällä tekstiä.
   */
  tutkinnonSuorittaneenOsaaminen: annotReplaceWith<string>(() => ""),
  /**
   * ePerusteiden yleiskuvaus työtehtävistä, joissa tutkinnon
   * suorittanut voi toimia (`tyotehtavatJoissaVoiToimia`), pelkkätekstinä
   * haastattelun kielellä. Antaa kysymyksenmuodostukselle työelämän sanastoa.
   */
  tutkinnonTyotehtavat: annotReplaceWith<string>(() => ""),
  opiskelijaProfiili: annotReplaceWith<OpiskelijaProfiili>(
    () =>
      ({
        opinnot: {
          perusKoulu: { status: "ei_kaynyt", valmistumisvuosi: null },
          koulutukset: [],
        },
        opinnotUlkomailla: {
          suorittanut: false,
          opinnot: [],
        },
        luvatJaKortit: { items: [] },
        tyokokemus: [],
      }) as unknown as OpiskelijaProfiili,
  ),
  rerunMuodostaKysymys: annotReplaceWith<boolean>(() => false),
});

export type AgentinTilaState = typeof AgentinTila.State;
export type AgentinTilaUpdate = typeof AgentinTila.Update;
