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
 * Raportointirajapinnan API-avainten palvelukerros. Avaimet
 * talletetaan vain hash-muodossa (SHA-256 + prosessitasoinen pepper); selväkielinen
 * avain palautetaan vain luonnin yhteydessä. Tarkistus tehdään
 * vakioaikaisella vertailulla.
 */

import type { ApiAvainLuotu, ApiAvainMeta } from "@ostu/models";
import { logger } from "@ostu/utils";
import { and, desc, eq } from "drizzle-orm";
import { database } from "../database/context";
import { apiAvaimet } from "../database/schema";
import {
  generoiApiAvain,
  hashitTasmaavat,
  laskeApiAvainHash,
  onApiAvaimenMuotoinen,
} from "./apiAvainCrypto";
import { kirjaaKonfiguraatioMuutos, type MuutosTekija } from "./konfiguraatioMuutosService";

export { API_AVAIN_PREFIX } from "./apiAvainCrypto";

let pepperVaroitettu = false;

/**
 * Lukee pepperin ympäristöstä. Tuotannossa puuttuva pepper on virhe
 * (hashaus heikkenisi huomaamatta); dev-ympäristössä sallitaan tyhjä varoituksella.
 */
function luePepper(): string {
  const pepper = process.env.AIMO_API_KEY_PEPPER?.trim();
  if (!pepper) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "AIMO_API_KEY_PEPPER puuttuu tuotannossa — API-avainten hashaus ei ole turvallista ilman pepperiä.",
      );
    }
    if (!pepperVaroitettu) {
      logger.warn(
        "AIMO_API_KEY_PEPPER puuttuu — API-avaimet hashataan ilman pepperiä (vain dev). Älä käytä tuotannossa.",
      );
      pepperVaroitettu = true;
    }
    return "";
  }
  return pepper;
}

function muotoileMeta(rivi: {
  id: number;
  etuliite: string;
  kuvaus: string | null;
  luotuAt: Date;
  viimeisinKayttoAt: Date | null;
  voimassa: boolean;
  kumottuAt: Date | null;
}): ApiAvainMeta {
  return {
    id: rivi.id,
    etuliite: rivi.etuliite,
    kuvaus: rivi.kuvaus,
    luotuAt: rivi.luotuAt.toISOString(),
    viimeisinKayttoAt: rivi.viimeisinKayttoAt?.toISOString() ?? null,
    voimassa: rivi.voimassa,
    kumottuAt: rivi.kumottuAt?.toISOString() ?? null,
  };
}

/**
 * Luo uusi API-avain. Generoi 256-bittisen satunnaisavaimen, tallentaa
 * vain hashin ja palauttaa selväkielisen avaimen kertaalleen.
 */
export async function luoApiAvain(params: {
  kuvaus?: string | null;
  tekija: MuutosTekija;
}): Promise<ApiAvainLuotu> {
  const { avain, etuliite, hash } = generoiApiAvain(luePepper());
  const kuvaus = params.kuvaus?.trim() || null;

  const db = database();
  const rivi = await db.transaction(async (tx) => {
    const [luotu] = await tx
      .insert(apiAvaimet)
      .values({
        etuliite,
        hash,
        kuvaus,
        luonutAimoUserId: params.tekija.aimoUserId,
      })
      .returning({
        id: apiAvaimet.id,
        etuliite: apiAvaimet.etuliite,
        kuvaus: apiAvaimet.kuvaus,
        luotuAt: apiAvaimet.luotuAt,
        viimeisinKayttoAt: apiAvaimet.viimeisinKayttoAt,
        voimassa: apiAvaimet.voimassa,
        kumottuAt: apiAvaimet.kumottuAt,
      });

    // Muutoshistoria: vain etuliite + kuvaus, ei koskaan selväkielistä
    // avainta tai hashia.
    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "api_avaimet",
      tunniste: String(luotu.id),
      uusiArvo: { etuliite: luotu.etuliite, kuvaus: luotu.kuvaus },
      kuvaus: `Luotu API-avain #${luotu.id} (${luotu.etuliite})`,
      tekija: params.tekija,
    });

    return luotu;
  });

  return { avain, meta: muotoileMeta(rivi) };
}

/** Listaa kaikki avaimet metatietoineen, uusin ensin. */
export async function listaaApiAvaimet(): Promise<ApiAvainMeta[]> {
  const db = database();
  const rivit = await db
    .select({
      id: apiAvaimet.id,
      etuliite: apiAvaimet.etuliite,
      kuvaus: apiAvaimet.kuvaus,
      luotuAt: apiAvaimet.luotuAt,
      viimeisinKayttoAt: apiAvaimet.viimeisinKayttoAt,
      voimassa: apiAvaimet.voimassa,
      kumottuAt: apiAvaimet.kumottuAt,
    })
    .from(apiAvaimet)
    .orderBy(desc(apiAvaimet.luotuAt));
  return rivit.map(muotoileMeta);
}

/**
 * Kumoaa avaimen pehmeästi: `voimassa = false`, `kumottu_at = now`.
 * Rivi säilyy historiaa varten. Palauttaa `true` jos rivi kumottiin.
 */
export async function kumoaApiAvain(id: number, tekija: MuutosTekija): Promise<boolean> {
  const db = database();
  return db.transaction(async (tx) => {
    const kumotut = await tx
      .update(apiAvaimet)
      .set({ voimassa: false, kumottuAt: new Date() })
      .where(and(eq(apiAvaimet.id, id), eq(apiAvaimet.voimassa, true)))
      .returning({ id: apiAvaimet.id, etuliite: apiAvaimet.etuliite });
    const kumottu = kumotut[0];
    if (!kumottu) return false;

    await kirjaaKonfiguraatioMuutos(tx, {
      kohdealue: "api_avaimet",
      tunniste: String(kumottu.id),
      vanhaArvo: { voimassa: true },
      uusiArvo: { voimassa: false },
      kuvaus: `Kumottu API-avain #${kumottu.id} (${kumottu.etuliite})`,
      tekija,
    });
    return true;
  });
}

/**
 * Tunnistaa raportointirajapinnan avaimen. Palauttaa voimassa olevan
 * avaimen tunnisteen (`id` + `etuliite`) audit-lokitusta varten tai
 * `null`, jos avain puuttuu/on virheellinen. Samalla päivittää
 * `viimeisin_kaytto_at`. Vertailu tehdään vakioajassa hashien välillä.
 * Ei koskaan palauta selväkielistä avainta eikä hashia.
 */
export async function tunnistaApiAvain(
  rawKey: string | undefined | null,
): Promise<{ id: number; etuliite: string } | null> {
  if (!onApiAvaimenMuotoinen(rawKey)) return null;
  const hash = laskeApiAvainHash(rawKey, luePepper());

  const db = database();
  const rivit = await db
    .select({ id: apiAvaimet.id, etuliite: apiAvaimet.etuliite, hash: apiAvaimet.hash })
    .from(apiAvaimet)
    .where(and(eq(apiAvaimet.hash, hash), eq(apiAvaimet.voimassa, true)));
  const rivi = rivit[0];
  if (!rivi) return null;

  // Vakioaikainen vertailu (defensiivinen; haku tehtiin jo hashilla).
  if (!hashitTasmaavat(hash, rivi.hash)) return null;

  await db
    .update(apiAvaimet)
    .set({ viimeisinKayttoAt: new Date() })
    .where(eq(apiAvaimet.id, rivi.id));
  return { id: rivi.id, etuliite: rivi.etuliite };
}

/**
 * Tarkistaa raportointirajapinnan avaimen. Palauttaa `true` jos avain
 * on voimassa; samalla päivittää `viimeisin_kaytto_at`. Ohut kääre
 * `tunnistaApiAvain`:n ympärille kutsujille, jotka eivät tarvitse avaimen tunnistetta.
 */
export async function tarkistaApiAvain(rawKey: string | undefined | null): Promise<boolean> {
  return (await tunnistaApiAvain(rawKey)) !== null;
}
