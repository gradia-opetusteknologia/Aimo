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

import { logger } from "@ostu/utils";
import { anonAccessAllowed } from "~/auth/anonAccess";
import { isOnContainerApps } from "~/env/azureEnv";

/**
 * Easy Authin `x-ms-client-principal*`-otsakkeet ovat luotettavia vain, kun Container Appsin
 * kirjautumissivuvaunu on sovelluksen edessä: se poistaa asiakkaan lähettämät otsakkeet ja
 * asettaa omansa. Ilman sivuvaunua kuka tahansa voisi väärentää tunnisteen ja roolit (T-7).
 *
 * Sovellus ei näe sivuvaunua suoraan, mutta sivuvaunu käsittelee aina itse polun
 * `/.auth/login/aad`. Jos pyyntö siihen päätyy sovellukselle asti, Easy Auth puuttuu.
 * Koetin pyytää polkua sovelluksen omasta osoitteesta, ja vastauksen merkkiotsakkeesta
 * tunnistaa, vastasiko sovellus (millä tahansa replikalla) vai sivuvaunu.
 */

/** Polku, jonka Easy Authin sivuvaunu käsittelee aina itse. */
export const EASY_AUTH_KOETINPOLKU = "/.auth/login/aad";
/** Vastausotsake, jolla sovellus kertoo koettimelle, että Easy Auth puuttuu. */
export const EASY_AUTH_PUUTTUU_OTSAKE = "x-aimo-easy-auth-puuttuu";

const IDENTITEETTIOTSAKE_ETULIITE = "x-ms-client-principal";
const KOETIN_AIKARAJA_MS = 5_000;
/** Ensimmäinen koetus odottaa, että revisio on valmis ottamaan liikennettä vastaan. */
const KOETIN_VIIVE_MS = 30_000;
const KOETIN_VALI_MS = 5 * 60_000;

export type EasyAuthTila = {
  puuttuu(): boolean;
  merkitsePuuttuvaksi(syy: string): void;
};

/** Prosessikohtainen tila. Kerran puuttuvaksi todettu pysyy sellaisena uudelleenkäynnistykseen. */
export function luoEasyAuthTila(): EasyAuthTila {
  let puuttuu = false;
  return {
    puuttuu: () => puuttuu,
    merkitsePuuttuvaksi(syy) {
      if (puuttuu) return;
      puuttuu = true;
      logger.error(
        `[easy-auth] Container Appsin kirjautuminen (Easy Auth) ei ole käytössä (${syy}). ` +
          "Identiteettiotsakkeet ohitetaan, joten kukaan ei pääse kirjautumaan. " +
          "Ota kirjautuminen käyttöön ja käynnistä revisio uudelleen.",
      );
    },
  };
}

export const easyAuthTila = luoEasyAuthTila();

/** Osuuko polku Easy Authin sivuvaunun omaan kirjautumispolkuun? */
export function onEasyAuthKoetinpolku(pathname: string): boolean {
  return pathname === EASY_AUTH_KOETINPOLKU || pathname.startsWith(`${EASY_AUTH_KOETINPOLKU}/`);
}

/**
 * Saako identiteettiotsakkeisiin luottaa? Container Appsin ulkopuolella kyllä (paikallinen
 * kehitys ja testit). Container Appsissa ei, jos Easy Auth on todettu puuttuvaksi tai
 * anonyymi kokeilupääsy on päällä, koska Easy Auth on silloin pois.
 */
export function luotetaankoIdentiteettiotsakkeisiin(tila: EasyAuthTila = easyAuthTila): boolean {
  if (!isOnContainerApps()) return true;
  return !anonAccessAllowed() && !tila.puuttuu();
}

/** Kopio otsakkeista ilman identiteettiotsakkeita, tai `null`, jos niitä ei ollut. */
export function ilmanIdentiteettiotsakkeita(headers: Headers): Headers | null {
  const poistettavat = [...headers.keys()].filter((nimi) =>
    nimi.toLowerCase().startsWith(IDENTITEETTIOTSAKE_ETULIITE),
  );
  if (poistettavat.length === 0) return null;
  const kopio = new Headers(headers);
  for (const nimi of poistettavat) kopio.delete(nimi);
  return kopio;
}

/**
 * Pyytää koetinpolkua sovelluksen omasta osoitteesta. Jos vastauksessa on merkkiotsake,
 * pyyntö päätyi sovellukselle ja Easy Auth puuttuu. Muu vastaus tai virhe ei muuta tilaa:
 * silloin otsakkeisiin luotetaan kuten ennenkin.
 */
export async function koetaEasyAuth(
  hostname: string,
  tila: EasyAuthTila,
  fetchFn: typeof fetch = fetch,
): Promise<"puuttuu" | "ei-sovellus" | "virhe"> {
  try {
    const res = await fetchFn(`https://${hostname}${EASY_AUTH_KOETINPOLKU}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(KOETIN_AIKARAJA_MS),
    });
    await res.body?.cancel();
    if (res.headers.has(EASY_AUTH_PUUTTUU_OTSAKE)) {
      tila.merkitsePuuttuvaksi("koetin");
      return "puuttuu";
    }
    return "ei-sovellus";
  } catch (e) {
    logger.warn(
      `[easy-auth] Koetin ei tavoittanut sovelluksen omaa osoitetta: ${e instanceof Error ? e.message : String(e)}`,
    );
    return "virhe";
  }
}

/** Ajaa koettimen viiveellä ja sen jälkeen säännöllisesti, kunnes Easy Auth todetaan puuttuvaksi. */
export function kaynnistaEasyAuthKoetin(
  hostname: string | undefined,
  tila: EasyAuthTila = easyAuthTila,
): void {
  if (!hostname) {
    logger.warn("[easy-auth] CONTAINER_APP_HOSTNAME puuttuu, joten Easy Authia ei koeteta.");
    return;
  }
  const aja = () => {
    if (!tila.puuttuu()) void koetaEasyAuth(hostname, tila);
  };
  setTimeout(aja, KOETIN_VIIVE_MS).unref();
  setInterval(aja, KOETIN_VALI_MS).unref();
}
