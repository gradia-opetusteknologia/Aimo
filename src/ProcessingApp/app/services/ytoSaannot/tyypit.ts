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
 * Yhteisten tutkinnon osien (YTO) vastaavuussääntöjen tyypit.
 *
 * Säännöt on johdettu suoraan OPH-3887-2026:n liitteistä 1–4
 * (`OPH-3887-2026-yto-vastaavuus.md`). Ne ovat **staattista dataa**, ei
 * LLM-tulkintaa: taulukon uudistuessa data päivitetään koodiin.
 *
 * Säännöt kirjoitetaan TypeScript-moduuleina eikä JSONina, koska pääkäyttäjälle
 * ei tule sääntöeditoria (päätös 6.8.2026). Tyypitetty data saa kääntäjän
 * kiinni kirjoitusvirheet (osa-aluetunniste, puuttuva sarake) heti, kun taas
 * JSON paljastaisi ne vasta ajossa.
 */

import type { LocalizedString, OsaamisTaso, YtoLahdeTyyppi } from "@ostu/models";

/** Kohdetutkinnon YTO-rakenteen kausi: `2026` = perusteet voimassa 1.8.2026 alkaen. */
export type KohdeKausi = "2026" | "2018";

/** Lähteenä olevan ammatillisen perustutkinnon YTO-rakenteen kausi. */
export type LahdeKausi = "2018-2026" | "2015-2018";

/** Lukion opetussuunnitelman perusteet -sarake OPH:n liitteissä 1 ja 2. */
export type LukioOps = "ops2019" | "ops2015" | "ops2003";

/** Yhteinen tutkinnon osa, jonka alle osa-alue raportilla sijoittuu. */
export type YtoOsa =
  | "viestinta_ja_vuorovaikutus"
  | "matemaattis_luonnontieteellinen"
  | "yhteiskunta_ja_tyoelama";

/** Kohdetutkinnon yksi YTO-osa-alue (raportin rivi). */
export interface KohdeOsaAlue {
  /** Vakaa sääntötunniste, esim. `VV_AI`. Ei riipu ePerusteiden id:istä. */
  id: string;
  ytoOsa: YtoOsa;
  nimi: LocalizedString;
  /** Pakollisten osaamistavoitteiden laajuus kohdetutkinnossa (osp). */
  osp: number;
}

/**
 * Lukio-opintojen vaatimuslauseke (OPH liite 1/2, yksi taulukon solu).
 *
 * Lausekkeet arvioidaan {@link VaatimusTulos}-rakenteeksi, jossa `taysi` kertoo
 * onko vaatimus kokonaan täytetty ja `osuus` kuinka suuri osa siitä on
 * kertynyt. Osittainen kertymä tuottaa raportille yhden pallon (11.8.2026
 * linjaus: "kesken lukio + osa vaadituista → 1 pallo").
 */
export type LukioVaatimus =
  /** Kaikkien osien täytyttävä. `osuus` = osien keskiarvo, jotta osittainenkin kertymä näkyy. */
  | { tyyppi: "kaikki"; osat: LukioVaatimus[] }
  /** Riittää että yksi osa täyttyy. `osuus` = paras osa. */
  | { tyyppi: "jokin"; osat: LukioVaatimus[] }
  /**
   * Oppiaineen **pakollisten** moduulien/kurssien kertymä.
   * `minLaajuus` on opintopisteitä (LOPS2019) ja `minMaara` kurssien
   * lukumäärä (LOPS2015/2003).
   */
  | {
      tyyppi: "aine";
      /** `koskioppiaineetyleissivistava`-koodit, esim. `["AI"]` tai `["A", "B1"]`. */
      aineet: string[];
      /** Kielirajaus kieliaineille (`kielivalikoima`-koodit, esim. `SV`). */
      kieli?: { on?: string[]; eiOle?: string[] };
      /** Oppimäärärajaus matematiikalle: `MAA` (pitkä) tai `MAB` (lyhyt). */
      oppimaara?: string[];
      /** Moduulit, joita ei lasketa mukaan (esim. `MAY1` on oma vaatimuksensa). */
      poisModuulit?: string[];
      minLaajuus?: number;
      minMaara?: number;
    }
  /** Nimetyt moduulit/kurssit, esim. `YH1`, `YH2`, `YH3`. */
  | {
      tyyppi: "moduulit";
      koodit: string[];
      /** Montako koodeista vaaditaan. Oletus: kaikki. */
      vahintaan?: number;
    }
  /**
   * Moduulin numeerinen arvosana. OPH: *"osaamisen tunnustaminen edellyttää
   * numeerista arvosanaa lukiosta"* (OP2). Omana lausekkeenaan, jotta suoritettu
   * mutta S-arvosanalla arvioitu moduuli tuottaa osittaisen kertymän eikä nollaa.
   */
  | { tyyppi: "arvosanaNumeerinen"; koodit: string[] };

/** Yhden osa-alueen sääntö liitteissä 1–2 (lukio → ammatillinen perustutkinto). */
export interface LukioSaanto {
  osaAlueId: string;
  /**
   * Sarakekohtaiset vaatimukset. Puuttuva sarake = *"Lukion pakollisissa
   * opinnoissa ei ole vastaavuutta"* → 0 palloa.
   */
  vaatimukset: Partial<Record<LukioOps, LukioVaatimus>>;
}

export interface LukioMatriisi {
  /** `liite1` tai `liite2`. */
  id: string;
  kohdeKausi: KohdeKausi;
  lahde: Extract<YtoLahdeTyyppi, "lukio">;
  /** Diaarinumero → OPS-sarake. */
  opsSarakkeet: { id: LukioOps; diaarit: string[] }[];
  saannot: LukioSaanto[];
}

/** OPH:n liitteiden 3–4 sarakkeen tila yhdelle osa-alueelle. */
export type VastaavuusTila =
  /** Täysi sisällöllinen vastaavuus (ei "puuttuu"-tekstiä taulukossa). */
  | "taysi"
  /** *"Osaamisen vastaavuus puuttuu …"* → kaksi palloa + tähti, kun osp täyttyy. */
  | "vastaavuus_puuttuu"
  /** *"Ei vastaavuutta"* → 0 palloa. */
  | "ei_vastaavuutta";

/** Yhden osa-alueen lähdesarake liitteessä 3/4. */
export interface PtLahdeSarake {
  tila: VastaavuusTila;
  /**
   * Lähteen osa-alueen koodit (`ammatillisenoppiaineet`). Loppu-`*` on
   * etuliitehaku: äidinkielellä on kielikohtaisia variantteja (`VVAI22`,
   * `VVAI23`, …), jotka kaikki tarkoittavat samaa osa-aluetta.
   */
  koodit?: string[];
  /** Lähdeperusteen pakollisten osaamistavoitteiden laajuus (osp). */
  osp?: number;
}

export interface PtSaanto {
  osaAlueId: string;
  lahteet: Partial<Record<LahdeKausi, PtLahdeSarake>>;
}

export interface PtMatriisi {
  /** `liite3` tai `liite4`. */
  id: string;
  kohdeKausi: KohdeKausi;
  lahde: Extract<YtoLahdeTyyppi, "ammatillinen_pt">;
  saannot: PtSaanto[];
}

/** Vaatimuslausekkeen arviointitulos. */
export interface VaatimusTulos {
  taysi: boolean;
  /** Kertymä välillä 0–1. */
  osuus: number;
}

/** Yhden osa-alueen arviointitulos yhdestä lähteestä. */
export interface OsaAlueTulos {
  osaAlueId: string;
  taso: OsaamisTaso;
  /** true = kaksi palloa + tähti (OPH: "Osaamisen vastaavuus puuttuu …"). */
  taydennysMerkinta: boolean;
  /** Lyhyt, lokalisoitu perustelu raportille. */
  peruste: LocalizedString;
}
