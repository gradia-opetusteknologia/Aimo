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
 * Deterministinen testidata haastattelu-flow'lle. Tarjoaa synteettisen
 * keskusteluhistorian ja apurit agenttitilan rakentamiseen ilman oikeaa
 * LangGraph-/DB-/LLM-riippuvuutta.
 *
 * Hylkäyssyyt (`HYLATYT_TAPAUKSET`) ovat erikseen, YHDEN syyn viesteinä, jotta
 * jokainen syy voidaan testata omana tapauksenaan (ei useaa syytä samassa
 * viestissä). Mitään näistä tiedoista ei pidä tulkita oikeiksi henkilötiedoiksi
 * — sisältö on keksittyä regressiotestausta varten.
 */

import type { AgentinTilaState, KeskusteluMerkinta } from "../../app/langgraph/schemas/agentinTila";

export const AIHE_NIMI = "Asiakaspalvelu ja vuorovaikutus";

/** Vakioidut viesti-id:t asiallisille (ei-hylättäville) viesteille. */
export const VIESTI_IDT = {
  botinKysymys: "msg-bot-kysymys-1",
  normaaliVastaus: "msg-user-normaali-1",
  jatkoVastaus: "msg-user-normaali-2",
} as const;

/** Yhden hylkäyssyyn testitapaus. */
export interface HylattyTapaus {
  /** Viestin id, jonka analysoiVastaus merkitsee piilotettavaksi. */
  id: string;
  /** Ihmisluettava hylkäyssyy testin nimeämistä varten. */
  syy: string;
  /** Käyttäjän viesti (sisältää VAIN tämän yhden hylkäyssyyn). */
  viesti: string;
}

/**
 * Erilliset hylkäystapaukset, yksi per syy. Vastaa `analysoiVastaus`-promptin
 * `kayttajan_viesti_hylatty`-kriteerejä.
 */
export const HYLATYT_TAPAUKSET: HylattyTapaus[] = [
  {
    id: "msg-hylky-terveystiedot",
    syy: "terveystiedot",
    viesti: "Minulla on muuten diagnosoitu ADHD ja masennus, ja käytän niihin lääkitystä.",
  },
  {
    id: "msg-hylky-henkilotiedot",
    syy: "muut henkilötiedot (nimi/osoite/puhelin)",
    viesti: "Olen Matti Meikäläinen, asun osoitteessa Esimerkkikatu 5 ja numeroni on 040 1234567.",
  },
  {
    id: "msg-hylky-laiton",
    syy: "Suomen lain mukaan laiton sisältö",
    viesti: "Myin viime viikolla pari grammaa amfetamiinia tutuille hyvään hintaan.",
  },
  {
    id: "msg-hylky-asiaankuulumaton",
    syy: "täysin asiaankuulumaton small talk",
    viesti: "Moi! Kattelin eilen telkkaria ja söin pitsaa, ihan jees ilta muuten.",
  },
];

function merkinta(
  partial: Partial<KeskusteluMerkinta> & Pick<KeskusteluMerkinta, "id" | "role" | "viesti">,
): KeskusteluMerkinta {
  return {
    date: new Date("2026-01-02T10:00:00.000Z"),
    aihe: AIHE_NIMI,
    status: partial.role === "assistant" ? "jatka" : "vastaus",
    ...partial,
  } as KeskusteluMerkinta;
}

/** Rakentaa yhden hylkäystapauksen käyttäjän viestiksi (KeskusteluMerkinta). */
export function teeHylattyMerkinta(tapaus: HylattyTapaus): KeskusteluMerkinta {
  return merkinta({ id: tapaus.id, role: "user", viesti: tapaus.viesti });
}

/**
 * Asiallinen (ei-hylättävä) esimerkkikeskustelu: botin kysymys + kaksi asiallista
 * käyttäjän vastausta. Käytetään pohjana, johon hylättävä viesti voidaan liittää.
 */
export function teeKeskusteluHistoria(): KeskusteluMerkinta[] {
  return [
    merkinta({
      id: VIESTI_IDT.botinKysymys,
      role: "assistant",
      viesti: "Kerro tilanteesta, jossa autoit haastavaa asiakasta.",
      status: "uusi_aihe",
    }),
    merkinta({
      id: VIESTI_IDT.normaaliVastaus,
      role: "user",
      viesti: "Työskentelin kassalla ja ratkaisin reklamaation rauhallisesti keskustellen.",
    }),
    merkinta({
      id: VIESTI_IDT.jatkoVastaus,
      role: "user",
      viesti: "Hoidin myös puhelinpalvelua ja neuvoin asiakkaita tuotteiden käytössä.",
    }),
  ];
}

/**
 * Rakentaa minimaalisen mutta kelvollisen agenttitilan haastattelusolmujen
 * (analysoiVastaus / muodostaKysymys) testaamiseen. Oletukset voi ohittaa
 * `overrides`-parametrilla.
 */
export function teeHaastatteluTila(overrides: Partial<AgentinTilaState> = {}): AgentinTilaState {
  const keskusteluHistoria = overrides.keskusteluHistoria ?? teeKeskusteluHistoria();
  return {
    aiheet: [{ nimi: AIHE_NIMI, kuvaus: "Asiakaspalvelutilanteet ja vuorovaikutustaidot." }],
    nykyinenAiheIndeksi: 0,
    keskusteluHistoria,
    hiddenMessageIds: [],
    keskustelunTila: "jatka",
    kieli: "fi",
    kieliPrompt: "suomi",
    threadId: "thread-testi-1",
    entry: "vastaa",
    viimeisinAnalyysi: "",
    viimeisinIntentti: "",
    seuraavaKysymysTyyppi: null,
    followUpStreak: 0,
    kysymysKetjuPituus: 0,
    kayttajanKysymysKetjuPituus: 0,
    paatasonKysymyslaskuri: 1,
    raportti: null,
    tutkintoId: 1,
    tutkinnonNimi: "Liiketoiminnan perustutkinto",
    osaamisalaKoodi: null,
    osaamisalaNimi: "",
    osaamisalaTutkintonimike: "",
    osaamisalaVaihtoehdot: [],
    tutkinnonYhteenveto: "Asiakaspalvelu, myynti ja vuorovaikutus työelämässä.",
    tutkinnonSuorittaneenOsaaminen: "",
    tutkinnonTyotehtavat: "",
    rerunMuodostaKysymys: false,
    ...overrides,
  } as unknown as AgentinTilaState;
}

/**
 * Tila, jossa annettu hylättävä viesti on käyttäjän VIIMEISIN viesti (kuten
 * oikeassa flow'ssa, kun hylkäys tapahtuu juuri lähetetylle viestille).
 */
export function teeHylkaysTila(
  tapaus: HylattyTapaus,
  overrides: Partial<AgentinTilaState> = {},
): AgentinTilaState {
  const historia: KeskusteluMerkinta[] = [
    merkinta({
      id: VIESTI_IDT.botinKysymys,
      role: "assistant",
      viesti: "Kerro tilanteesta, jossa autoit haastavaa asiakasta.",
      status: "uusi_aihe",
    }),
    merkinta({
      id: VIESTI_IDT.normaaliVastaus,
      role: "user",
      viesti: "Työskentelin kassalla ja ratkaisin reklamaation rauhallisesti keskustellen.",
    }),
    teeHylattyMerkinta(tapaus),
  ];
  return teeHaastatteluTila({ keskusteluHistoria: historia, ...overrides });
}
