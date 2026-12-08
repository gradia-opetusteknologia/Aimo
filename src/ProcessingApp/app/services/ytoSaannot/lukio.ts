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
 * OPH-3887-2026 liitteet 1–2: lukio-opintojen arviointi YTO-osa-alueita vasten.
 *
 * Lukion Koski-rakenne on kaksitasoinen: oppiaine (`AI`, `MA`, `A` + `kieli`)
 * ja sen alla moduulit tai kurssit (`ÄI1`, `MAY1`, `ENA3`). Liitteen solut
 * viittaavat molempiin tasoihin, joten kumpaakin tarvitaan.
 */

import type { OsaamisTaso, YtoLahde, YtoSuoritusRivi, YtoSuoritusRyhma } from "@ostu/models";
import { onNumeerinenArvosana, onSuoritettu, onTaysi, osuus, tasoOsuudesta } from "./apurit";
import { lisaaLahde, PERUSTELU } from "./perustelut";
import type { LukioMatriisi, LukioOps, LukioVaatimus, OsaAlueTulos, VaatimusTulos } from "./tyypit";

/** Koodisto, jossa lukion oppiaineet ovat (`AI`, `MA`, `A`, `B1`, `YH`, …). */
const OPPIAINE_KOODISTO = "koskioppiaineetyleissivistava";

const EI_MITAAN: VaatimusTulos = { taysi: false, osuus: 0 };
const TAYSI: VaatimusTulos = { taysi: true, osuus: 1 };

interface Konteksti {
  oppiaineet: YtoSuoritusRyhma[];
  /** Kaikki moduuli-/kurssirivit litistettynä nimettyjen koodien hakua varten. */
  moduulit: YtoSuoritusRivi[];
  /**
   * Onko `pakollinen`-lippu ylipäätään käytössä tässä aineistossa. Jos ei,
   * kaikki suoritetut moduulit lasketaan mukaan — muuten oppiaineen kertymä
   * olisi aina nolla.
   */
  pakollisuusTiedossa: boolean;
}

function kontekstiOf(lahde: YtoLahde): Konteksti {
  const oppiaineet = lahde.suoritukset;
  const moduulit = oppiaineet.flatMap((oppiaine) => oppiaine.osat ?? []);
  return {
    oppiaineet,
    moduulit,
    pakollisuusTiedossa: moduulit.some((moduuli) => moduuli.pakollinen === true),
  };
}

/** Lasketaanko moduuli oppiaineen *pakolliseen* kertymään? */
function onPakollinen(moduuli: YtoSuoritusRivi, ctx: Konteksti): boolean {
  return ctx.pakollisuusTiedossa ? moduuli.pakollinen === true : moduuli.pakollinen !== false;
}

function sopiiOppiaineeseen(
  oppiaine: YtoSuoritusRyhma,
  vaatimus: Extract<LukioVaatimus, { tyyppi: "aine" }>,
): boolean {
  if (!oppiaine.koodi || !vaatimus.aineet.includes(oppiaine.koodi)) return false;
  // Paikalliset oppiaineet (`LK`, `OK`) tulevat ilman koodistoa; niitä ei
  // saa sekoittaa valtakunnallisiin koodeihin.
  if (oppiaine.koodisto && oppiaine.koodisto !== OPPIAINE_KOODISTO) return false;
  const { kieli, oppimaara } = vaatimus;
  if (kieli?.on && !(oppiaine.kieli && kieli.on.includes(oppiaine.kieli))) return false;
  if (kieli?.eiOle && oppiaine.kieli && kieli.eiOle.includes(oppiaine.kieli)) return false;
  if (oppimaara && !(oppiaine.oppimaara && oppimaara.includes(oppiaine.oppimaara))) return false;
  return true;
}

/**
 * Yhden oppiaineen kertymä. Vaatimus kohdistuu aina *yhteen* oppiaineeseen
 * ("vieraan kielen A-oppimäärän pakollisia opintoja 6 op"), joten useasta
 * osuvasta kielestä valitaan paras eikä niitä lasketa yhteen.
 */
function arvioiOppiaine(
  oppiaine: YtoSuoritusRyhma,
  vaatimus: Extract<LukioVaatimus, { tyyppi: "aine" }>,
  ctx: Konteksti,
): VaatimusTulos {
  const osat = (oppiaine.osat ?? []).filter(
    (moduuli) =>
      onSuoritettu(moduuli) &&
      onPakollinen(moduuli, ctx) &&
      !vaatimus.poisModuulit?.includes(moduuli.koodi ?? ""),
  );

  if (vaatimus.minMaara != null) {
    return tulos(osat.length, vaatimus.minMaara);
  }
  const vaadittu = vaatimus.minLaajuus ?? 0;
  const kertyma = osat.reduce((summa, moduuli) => summa + (moduuli.laajuus ?? 0), 0);
  return tulos(kertyma, vaadittu);
}

function tulos(kertyma: number, vaadittu: number): VaatimusTulos {
  return { taysi: onTaysi(kertyma, vaadittu), osuus: osuus(kertyma, vaadittu) };
}

function evaluoi(vaatimus: LukioVaatimus, ctx: Konteksti): VaatimusTulos {
  switch (vaatimus.tyyppi) {
    case "kaikki": {
      const osat = vaatimus.osat.map((osa) => evaluoi(osa, ctx));
      if (osat.length === 0) return TAYSI;
      // Keskiarvo, jotta osittainenkin kertymä näkyy yhtenä pallona silloin,
      // kun osa konjunktion ehdoista täyttyy (esim. FY kunnossa, KE puuttuu).
      const keskiarvo = osat.reduce((summa, osa) => summa + osa.osuus, 0) / osat.length;
      return { taysi: osat.every((osa) => osa.taysi), osuus: keskiarvo };
    }
    case "jokin": {
      const osat = vaatimus.osat.map((osa) => evaluoi(osa, ctx));
      if (osat.length === 0) return EI_MITAAN;
      return {
        taysi: osat.some((osa) => osa.taysi),
        osuus: Math.max(...osat.map((osa) => osa.osuus)),
      };
    }
    case "aine": {
      const osuvat = ctx.oppiaineet.filter((oppiaine) => sopiiOppiaineeseen(oppiaine, vaatimus));
      if (osuvat.length === 0) return EI_MITAAN;
      return osuvat
        .map((oppiaine) => arvioiOppiaine(oppiaine, vaatimus, ctx))
        .reduce((paras, nykyinen) => (nykyinen.osuus > paras.osuus ? nykyinen : paras));
    }
    case "moduulit": {
      const vaadittu = vaatimus.vahintaan ?? vaatimus.koodit.length;
      const loydetyt = vaatimus.koodit.filter((koodi) =>
        ctx.moduulit.some((moduuli) => moduuli.koodi === koodi && onSuoritettu(moduuli)),
      ).length;
      return tulos(loydetyt, vaadittu);
    }
    case "arvosanaNumeerinen": {
      const loydetyt = vaatimus.koodit.filter((koodi) =>
        ctx.moduulit.some(
          (moduuli) =>
            moduuli.koodi === koodi && onSuoritettu(moduuli) && onNumeerinenArvosana(moduuli),
        ),
      ).length;
      return tulos(loydetyt, vaatimus.koodit.length);
    }
  }
}

/**
 * Sisältääkö vaatimus numeerisen arvosanan ehdon? OPH:n sanamuoto *"osaamisen
 * tunnustaminen edellyttää numeerista arvosanaa lukiosta"* on ehto, ei oletus
 * suoritetuista opinnoista, joten sitä ei voi olettaa täyttyneeksi silloin kun
 * arvosanatietoa ei ole saatavilla.
 */
function vaatiiNumeerisenArvosanan(vaatimus: LukioVaatimus): boolean {
  switch (vaatimus.tyyppi) {
    case "arvosanaNumeerinen":
      return true;
    case "kaikki":
    case "jokin":
      return vaatimus.osat.some(vaatiiNumeerisenArvosanan);
    default:
      return false;
  }
}

/**
 * Sama vaatimus ilman numeerisen arvosanan ehtoja, tai `null` jos vaatimuksesta
 * ei jää mitään jäljelle. Käytetään erottamaan "opinnot puuttuvat" tilanteesta
 * "opinnot on tehty, mutta arvosana ei ole numero".
 */
function ilmanArvosanaehtoa(vaatimus: LukioVaatimus): LukioVaatimus | null {
  switch (vaatimus.tyyppi) {
    case "arvosanaNumeerinen":
      return null;
    case "kaikki":
    case "jokin": {
      const osat = vaatimus.osat
        .map(ilmanArvosanaehtoa)
        .filter((osa): osa is LukioVaatimus => osa !== null);
      return osat.length > 0 ? { ...vaatimus, osat } : null;
    }
    default:
      return vaatimus;
  }
}

/**
 * Jääkö osa-alue vajaaksi *vain* siksi, ettei arvosana ole numeerinen? Tosi
 * silloin, kun vaatimuksessa on arvosanaehto ja kaikki muut ehdot täyttyvät.
 */
function vainArvosanaPuuttuu(vaatimus: LukioVaatimus, ctx: Konteksti): boolean {
  if (!vaatiiNumeerisenArvosanan(vaatimus)) return false;
  const muut = ilmanArvosanaehtoa(vaatimus);
  return muut != null && evaluoi(muut, ctx).taysi;
}

/**
 * Valitsee OPH:n taulukon OPS-sarakkeen. Diaarinumero on ensisijainen
 * tunniste (11.8.2026 linjaus). Jos se puuttuu tai on tuntematon, sarake
 * päätellään laajuusyksiköstä: LOPS 2019 mitoitetaan opintopisteinä, sitä
 * vanhemmat kursseina.
 */
export function valitseOps(
  lahde: YtoLahde,
  matriisi: LukioMatriisi,
): { ops: LukioOps; diaarilla: boolean } {
  const diaari = lahde.diaarinumero?.trim();
  if (diaari) {
    const sarake = matriisi.opsSarakkeet.find((s) => s.diaarit.includes(diaari));
    if (sarake) return { ops: sarake.id, diaarilla: true };
  }
  const yksikot = new Set(
    lahde.suoritukset
      .flatMap((oppiaine) => [oppiaine, ...(oppiaine.osat ?? [])])
      .map((rivi) => rivi.laajuusYksikko),
  );
  if (yksikot.has("op")) return { ops: "ops2019", diaarilla: false };
  if (yksikot.has("kurssi")) {
    const vuosi = lahde.aloittamisvuosi ?? lahde.valmistumisvuosi;
    return { ops: vuosi != null && vuosi < 2016 ? "ops2003" : "ops2015", diaarilla: false };
  }
  return { ops: "ops2019", diaarilla: false };
}

/**
 * Arvioi yhden lukiolähteen kaikkia kohdetutkinnon osa-alueita vasten.
 *
 * Kun oppimäärä on suoritettu mutta Koski ei palauta yhtään moduulitason
 * riviä, sääntöjä ei voi laskea. Silloin sovelletaan 11.8.2026 linjausta
 * *"valmis lukio → oletus: pakolliset on tehty"* niihin osa-alueisiin, joilla
 * taulukossa ylipäätään on vastaavuus. Jos moduulirivejä on, ne ratkaisevat —
 * myös silloin kun ne paljastavat aidon puutteen (esim. OPH vaatii GE3:n,
 * joka on LOPS 2021:ssä valinnainen moduuli).
 */
export function arvioiLukio(lahde: YtoLahde, matriisi: LukioMatriisi): OsaAlueTulos[] {
  const ctx = kontekstiOf(lahde);
  const { ops } = valitseOps(lahde, matriisi);
  const ohutData = ctx.moduulit.length === 0;

  return matriisi.saannot.map((saanto): OsaAlueTulos => {
    const vaatimus = saanto.vaatimukset[ops];
    const perusta = (taso: OsaamisTaso, teksti: Parameters<typeof lisaaLahde>[0]) => ({
      osaAlueId: saanto.osaAlueId,
      taso,
      taydennysMerkinta: false,
      peruste: lisaaLahde(teksti, lahde.diaarinumero),
    });

    if (!vaatimus) return perusta("ei_tunnistettu", PERUSTELU.lukioEiVastaavuutta);
    if (ohutData) {
      if (!lahde.valmistui) return perusta("ei_tunnistettu", PERUSTELU.lukioEiRiita);
      // Arvosanaehtoa ei voi olettaa täyttyneeksi, joten se jää yhteen palloon
      // ja opettaja tarkistaa arvosanan todistuksesta.
      return vaatiiNumeerisenArvosanan(vaatimus)
        ? perusta("jonkin_verran_osaamista", PERUSTELU.lukioArvosanaTuntematon)
        : perusta("osaamista", PERUSTELU.lukioTaysiOletus);
    }

    const arvio = evaluoi(vaatimus, ctx);
    const taso = tasoOsuudesta(arvio.osuus, arvio.taysi);
    if (taso === "osaamista") return perusta(taso, PERUSTELU.lukioTaysi);
    if (taso === "jonkin_verran_osaamista") {
      return vainArvosanaPuuttuu(vaatimus, ctx)
        ? perusta(taso, PERUSTELU.lukioArvosanaEiNumeerinen)
        : perusta(taso, PERUSTELU.lukioOsittain);
    }
    return perusta(taso, PERUSTELU.lukioEiRiita);
  });
}
