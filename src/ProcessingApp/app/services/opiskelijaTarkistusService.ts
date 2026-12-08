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
 * Opiskelijaprofiilin tarkistus ennen haastattelua. Täydentää
 * profiilin `liittyyTutkintoon`-merkinnät kielimallilla ja palauttaa profiilin
 * yhteenvetonäkymälle.
 *
 * Merkinnät ovat esitysasua (yhteenvedon ja raportin liittyvyyschip), eivät
 * haastattelun toiminnan edellytys, joten kielimallin epäonnistuminen ei saa
 * estää opiskelijaa etenemästä haastatteluun.
 *
 * Siksi kielimallin vastausta ei koskaan käytetä profiilina, vaan siitä
 * poimitaan pelkät `liittyyTutkintoon`-arvot, jotka asetetaan validoituun
 * syöteprofiiliin. `OpiskelijaProfiili` on `.strict()`, joten aiemmin mikä
 * tahansa mallin keksimä ylimääräinen kenttä, pudotettu rivi tai muuttunut
 * arvo hylkäsi koko vastauksen ja esti yhteenvedon latautumisen. Nyt tulos on
 * rakenteeltaan kelvollinen määritelmän nojalla ja pahin mahdollinen seuraus
 * mallin sekoilusta on, että liittyvyysmerkinnät jäävät oletusarvoihinsa.
 */

import {
  type ErrorResponse,
  ilmanYtoLahteita,
  LiittyyTutkintoon,
  OpiskelijaProfiili,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import outdent from "outdent";
import { runLLMWithRetry } from "../langgraph/llm";
import { sanitizeDeepStrings } from "../utils/inputSanitization";
import { EperusteetService } from "./eperusteetService";
import { mitatoiMuokatutKentat } from "./opintopolku/kenttametatiedot";

export type OpiskelijaTarkistusTulos =
  | { tila: "ok"; profiili: OpiskelijaProfiili }
  | { tila: "virheellinen_syote"; virhe: ErrorResponse };

/**
 * Yhden mallikutsun aikakatkaisu. `runLLMWithRetry` yrittää oletuksena kahdesti
 * ja kertoo aikakatkaisun pääkäyttäjän säätämällä `timeoutMultiplier`illa, joten
 * yksittäinen arvo ei riitä rajaamaan kokonaiskestoa.
 */
const YRITYKSEN_AIKAKATKAISU_MS = 20_000;

/**
 * Koko rikastuksen kattobudjetti. Yhteenvetonäkymä kutsuu tätä UIAppin
 * palvelinfunktion kautta, jolla on oma aikakatkaisunsa; jos se ehtii ensin,
 * opiskelija saa virheruudun eikä pääse haastatteluun. Merkinnät ovat
 * esitysasua, joten budjetin ylittyessä on oikein palauttaa profiili
 * oletusmerkinnöillä. Pidettävä selvästi alle `tarkistaOpiskelijaFn`:n rajan.
 */
const RIKASTUKSEN_AIKABUDJETTI_MS = 42_000;

/**
 * Rajaa lupauksen kestoa ja nielaisee virheet: rikastus ei saa koskaan kaataa
 * pyyntöä eikä venyttää sitä yli budjetin.
 */
function aikabudjetilla<T>(lupaus: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const ajastin = setTimeout(() => resolve(null), ms);
    const valmis = (arvo: T | null) => {
      clearTimeout(ajastin);
      resolve(arvo);
    };
    lupaus.then(valmis, (virhe) => {
      logger.error("tarkistaOpiskelija: LLM-kutsu epäonnistui:", (virhe as Error)?.message);
      valmis(null);
    });
  });
}

type Tuntematon = Record<string, unknown>;

function onObjekti(arvo: unknown): arvo is Tuntematon {
  return typeof arvo === "object" && arvo !== null && !Array.isArray(arvo);
}

/**
 * Profiili kehotetta varten. Karsitaan kaikki, mistä mallin ei kuulu päättää:
 * `ytoLahteet` ja `kenttametatiedot` ovat koneluettavaa oheisdataa, joka vain
 * kasvattaisi kehotetta, `onTyokokemusta` on lomakkeen oma valinta (sama tieto
 * näkyy jo `tyokokemus`-taulukossa), ja `perusKoulu` sekä ammatilliset koulutukset ovat
 * kiinteitä sääntöjä, jotka asetetaan koodissa ({@link sovellaLiittyvyydet}).
 * Peruskoulun mukana kulkisi kehotteeseen myös `status`-arvo `"ei_kaynyt"`,
 * joka muistuttaa erehdyttävästi pyydettyä `liittyyTutkintoon`-arvoa
 * `"ei_liity"`.
 *
 * Koulutusrivit säilytetään taulukossa paikoillaan (ammatilliset korvataan
 * paikkamerkillä), koska vastaus luetaan indeksin perusteella.
 */
function profiiliKehotteeseen(profiili: OpiskelijaProfiili): unknown {
  const {
    opinnot,
    kenttametatiedot: _meta,
    onTyokokemusta: _onTyokokemusta,
    ...muut
  } = ilmanYtoLahteita(profiili);
  const { perusKoulu: _perusKoulu, koulutukset, ...opinnotIlmanPeruskoulua } = opinnot;
  return {
    ...muut,
    opinnot: {
      ...opinnotIlmanPeruskoulua,
      koulutukset: koulutukset.map((koulutus) =>
        koulutus.tyyppi === "ammatillinenKoulutus" ? { tyyppi: koulutus.tyyppi } : koulutus,
      ),
    },
  };
}

function rakennaKehote(profiili: OpiskelijaProfiili, tutkintoDetails: unknown): string {
  return outdent`
    TEHTÄVÄ:
    - Saat opiskelijan profiilin (JSON) sekä tutkinnon tiedot.
    - Tehtäväsi on täyttää/korjata "liittyyTutkintoon"-kentät arvoihin { "liittyy" | "saattaa_liittya" | "ei_liity" } sen mukaan miten avainsanoja esiintyy tutkinnon tiedoissa.
    - ÄLÄ muuta mitään muita kenttiä tai arvoja.

    SÄÄNNÖT:
    - Käytä "liittyy" vain, jos siinä on selkeä yhteys tutkinnon tietoihin.
    - Käytä "saattaa_liittya", jos opiskelijalla on yli vuoden kestäneitä opintoja tai yli vuoden kestänyttä työkokemusta vaikka ne ei suoraan liittyisi tutkintoon.
    - Jos et ole varma liittyykö tutkintoon, käytä "saattaa_liittya".

    KENTTÄSIJOITTELU (TÄRKEÄÄ):
    - Lisää/korjaa "liittyyTutkintoon" VAIN seuraaviin objekteihin:
      * opinnot.koulutukset[n] (yksittäiset koulutusobjektit)
      * tyokokemus[n]

    TAULUKOIDEN JÄRJESTYS (KRIITTINEN):
    - Palauta "opinnot.koulutukset" ja "tyokokemus" täsmälleen yhtä pitkinä ja samassa järjestyksessä kuin syötteessä.
    - ÄLÄ poista, lisää, yhdistä tai järjestä rivejä uudelleen. Vastaus luetaan rivin sijainnin perusteella.

    TUTKINNON TIEDOT (JSON):
    ${JSON.stringify(tutkintoDetails)}

    TÄYTETTÄVÄ OPISKELIJAN PROFIILI (JSON):
    ${JSON.stringify(sanitizeDeepStrings(profiiliKehotteeseen(profiili)))}

    VAATIMUS: Palauta VAIN päivitetty OpiskelijaProfiili JSON-muodossa, ilman selityksiä tai koodiaitoja.`;
}

/** Kielimallin toistuvat kirjoitusvirheet enum-arvoissa. */
const liittyvyydenKirjoitusvirheet: Record<string, string> = {
  liityy: "liittyy",
  saattaa_liitya: "saattaa_liittya",
  ei_liitty: "ei_liity",
};

/** Palauttaa kelvollisen liittyvyysarvon tai `undefined`, jos arvo ei kelpaa. */
function lueLiittyvyys(arvo: unknown): LiittyyTutkintoon | undefined {
  if (arvo == null) return undefined;
  const raaka = String(arvo).trim();
  const tulos = LiittyyTutkintoon.safeParse(liittyvyydenKirjoitusvirheet[raaka] ?? raaka);
  return tulos.success ? tulos.data : undefined;
}

/**
 * Poimii yhden taulukon rivikohtaiset liittyvyysarvot. Palauttaa `null`, jos
 * taulukkoa ei löydy tai sen pituus ei täsmää syötteeseen — silloin rivien
 * kohdistus indeksillä ei ole luotettava eikä mitään saa poimia.
 */
function poimiLiittyvyydet(
  vastaus: unknown,
  odotettuPituus: number,
  ...polku: string[]
): (LiittyyTutkintoon | undefined)[] | null {
  let nykyinen: unknown = vastaus;
  for (const osa of polku) {
    if (!onObjekti(nykyinen)) return null;
    nykyinen = nykyinen[osa];
  }
  if (!Array.isArray(nykyinen) || nykyinen.length !== odotettuPituus) return null;
  return nykyinen.map((rivi) =>
    onObjekti(rivi) ? lueLiittyvyys(rivi.liittyyTutkintoon) : undefined,
  );
}

/** Onko vastauksesta luettavissa edes toisen taulukon liittyvyydet. */
function onKayttokelpoinenVastaus(vastaus: unknown, syote: OpiskelijaProfiili): boolean {
  if (!onObjekti(vastaus)) return false;
  return (
    poimiLiittyvyydet(vastaus, syote.opinnot.koulutukset.length, "opinnot", "koulutukset") !==
      null || poimiLiittyvyydet(vastaus, syote.tyokokemus.length, "tyokokemus") !== null
  );
}

/**
 * Rakentaa tuloksen syöteprofiilista ja asettaa siihen vain liittyvyysarvot.
 * Kiinteät säännöt ovat koodissa eivätkä kehotteessa: peruskoulu ei koskaan
 * liity tutkintoon ja ammatillinen koulutus liittyy aina.
 */
function sovellaLiittyvyydet(syote: OpiskelijaProfiili, vastaus: unknown): OpiskelijaProfiili {
  const koulutusten = poimiLiittyvyydet(
    vastaus,
    syote.opinnot.koulutukset.length,
    "opinnot",
    "koulutukset",
  );
  const tyokokemusten = poimiLiittyvyydet(vastaus, syote.tyokokemus.length, "tyokokemus");

  return {
    ...syote,
    opinnot: {
      ...syote.opinnot,
      perusKoulu: { ...syote.opinnot.perusKoulu, liittyyTutkintoon: "ei_liity" },
      koulutukset: syote.opinnot.koulutukset.map((koulutus, i) => ({
        ...koulutus,
        liittyyTutkintoon:
          koulutus.tyyppi === "ammatillinenKoulutus"
            ? "liittyy"
            : (koulutusten?.[i] ?? koulutus.liittyyTutkintoon),
      })),
    },
    tyokokemus: syote.tyokokemus.map((tyo, i) => ({
      ...tyo,
      liittyyTutkintoon: tyokokemusten?.[i] ?? tyo.liittyyTutkintoon,
    })),
  };
}

/**
 * Mitätöi Oma opintopolku -alkuperämerkinnät kentiltä, joita
 * opiskelija on sittemmin muokannut.
 */
function paivitaKenttametatiedot(profiili: OpiskelijaProfiili): OpiskelijaProfiili {
  if (profiili.kenttametatiedot) {
    profiili.kenttametatiedot = mitatoiMuokatutKentat(profiili, profiili.kenttametatiedot);
  }
  return profiili;
}

export async function tarkistaOpiskelijaProfiili(params: {
  rawProfile: unknown;
  tutkintoId: string;
}): Promise<OpiskelijaTarkistusTulos> {
  const validointi = OpiskelijaProfiili.safeParse(params.rawProfile);
  if (!validointi.success) {
    const ensimmainen = validointi.error.issues[0];
    return {
      tila: "virheellinen_syote",
      virhe: {
        error: `Virheellinen OpiskelijaProfiili: ${ensimmainen?.message || "validointi epäonnistui"}`,
        field: ensimmainen?.path?.join("."),
      },
    };
  }

  const syoteProfiili = validointi.data;

  let tutkintoDetails: unknown = null;
  try {
    tutkintoDetails = await EperusteetService.getTutkintoDetails(params.tutkintoId, "fi");
  } catch (e) {
    logger.error("tarkistaOpiskelija: ePerusteet fetch failed:", (e as Error)?.message);
  }

  const vastaus = await aikabudjetilla(
    runLLMWithRetry({
      prompt: rakennaKehote(syoteProfiili, tutkintoDetails),
      timeoutMs: YRITYKSEN_AIKAKATKAISU_MS,
      responseType: "json",
      model: "chat",
      tag: "tarkistaOpiskelija",
      // Vastaus, josta ei saa poimittua yhtään liittyvyyttä, on yhtä
      // käyttökelvoton kuin jäsentymätön, joten se johtaa uusintayritykseen.
      validate: (ehdokas) => onKayttokelpoinenVastaus(ehdokas, syoteProfiili),
    }),
    RIKASTUKSEN_AIKABUDJETTI_MS,
  );

  if (vastaus == null) {
    logger.warn(
      "tarkistaOpiskelija: LLM ei tuottanut luettavia liittyvyyksiä, käytetään oletusarvoja",
    );
  }

  return {
    tila: "ok",
    profiili: paivitaKenttametatiedot(sovellaLiittyvyydet(syoteProfiili, vastaus)),
  };
}
