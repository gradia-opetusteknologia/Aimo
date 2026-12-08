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
 * ePerusteet/TOTSU-aineiston karsinta. Tietokantaan EI talleteta koko
 * raakaa ePerusteet-vastausta vaan ainoastaan ne kentät, joita Aimon lukupolku
 * (`eperusteetService`-mapperit, haastattelu, raportti, Koski-täsmäytys) lukee.
 *
 * Karsittu rakenne säilyttää ePerusteet-aineiston **muodon** niiltä osin kuin
 * mapperit sitä lukevat, jolloin sama lukupolku toimii sekä levyltä että
 * tietokannasta luettuna ilman muutoksia mappereihin.
 */

import {
  isRecord,
  type RaakaKohdealue,
  type RaakaOsaamisala,
  type RaakaPeruste,
  type RaakaRakenneSolmu,
  type RaakaSuoritustapa,
  type RaakaTotsu,
  type RaakaTotsuOsa,
  type RaakaTutkinnonOsa,
  type RaakaTutkinnonOsaViite,
  type RaakaTutkintonimike,
  raakaObjekti,
  raakaTaulukko,
} from "./eperusteetTyypit";

/** Karsittu objekti: vain lukupolun tarvitsemat kentät. */
type Karsittu = Record<string, unknown>;

/** Säilytä `LocalizedString`-objektista vain kielikoodit `fi`/`sv`/`en`. */
function pickLocalized(obj: unknown): Record<string, string> | undefined {
  if (!isRecord(obj)) return undefined;
  const out: Record<string, string> = {};
  for (const lang of ["fi", "sv", "en"] as const) {
    const v = obj[lang];
    if (typeof v === "string") out[lang] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Karsi kohdealueet-lista pelkkään `kuvaus`-LocalizedStringiin. */
function trimKohdealueet(
  kohdealueet: unknown,
): Array<{ kuvaus?: Record<string, string> }> | undefined {
  if (!Array.isArray(kohdealueet)) return undefined;
  const out = raakaTaulukko<RaakaKohdealue>(kohdealueet)
    .map((ka) => {
      const kuvaus = pickLocalized(ka?.kuvaus);
      return kuvaus ? { kuvaus } : null;
    })
    .filter((v): v is { kuvaus: Record<string, string> } => v !== null);
  return out.length > 0 ? out : undefined;
}

/** Karsi yksittäinen tutkinnon osa (perusteen `tutkinnonOsat[]`). */
function trimOsa(raaka: unknown): unknown {
  const u = raakaObjekti<RaakaTutkinnonOsa>(raaka);
  if (!u) return raaka;
  const out: Karsittu = {};
  if (u.id != null) out.id = u.id;
  if (u._id != null) out._id = u._id;
  if (u.koodiArvo != null) out.koodiArvo = u.koodiArvo;
  const nimi = pickLocalized(u.nimi);
  if (nimi) out.nimi = nimi;
  const oso = pickLocalized(u.ammattitaidonOsoittamistavat);
  if (oso) out.ammattitaidonOsoittamistavat = oso;
  const ka2019 = trimKohdealueet(u?.ammattitaitovaatimukset2019?.kohdealueet);
  if (ka2019) out.ammattitaitovaatimukset2019 = { kohdealueet: ka2019 };
  const ka = trimKohdealueet(u?.ammattitaitovaatimukset?.kohdealueet);
  if (ka) out.ammattitaitovaatimukset = { kohdealueet: ka };
  return out;
}

/** Karsi yksittäinen tutkinnon osan viite (`tutkinnonOsaViitteet[]`). */
function trimViite(raaka: unknown): unknown {
  const v = raakaObjekti<RaakaTutkinnonOsaViite>(raaka);
  if (!v) return raaka;
  const out: Karsittu = {};
  if (v.id != null) out.id = v.id;
  if (v._id != null) out._id = v._id;
  if (v._tutkinnonOsa != null) out._tutkinnonOsa = v._tutkinnonOsa;
  if (v.tutkinnonOsa != null) out.tutkinnonOsa = v.tutkinnonOsa;
  if (v.laajuus != null) out.laajuus = v.laajuus;
  if (v.jarjestys != null) out.jarjestys = v.jarjestys;
  return out;
}

/** Karsi rakennepuun solmu rekursiivisesti. */
function trimRakenneNode(raaka: unknown): unknown {
  const node = raakaObjekti<RaakaRakenneSolmu>(raaka);
  if (!node) return raaka;
  const out: Karsittu = {};
  if (node._tutkinnonOsaViite != null) out._tutkinnonOsaViite = node._tutkinnonOsaViite;
  if (node.rooli != null) out.rooli = node.rooli;
  const nimi = pickLocalized(node.nimi);
  if (nimi) out.nimi = nimi;
  if (node.osaamisala?.osaamisalakoodiArvo != null) {
    out.osaamisala = { osaamisalakoodiArvo: node.osaamisala.osaamisalakoodiArvo };
    // Osaamisalaryhmän kuvaus sisältää tutkintonimikkeen nimen
    // sellaisenaan (esim. "Lymfahieroja (EAT)"). Säilytetään, jotta
    // nimike↔osaamisala-kytkös voidaan johtaa kun koodisto-tason kytkös puuttuu
    // (deriveNimikeOsaamisalaFromRakenne).
    const kuvaus = pickLocalized(node.kuvaus);
    if (kuvaus) out.kuvaus = kuvaus;
  }
  // Osa perusteista (esim. media-alan ja kuvallisen ilmaisun PT)
  // ilmaisee nimike↔osaamisala-kytköksen rakenteellisesti: osaamisalaryhmän
  // alla on `rooli="tutkintonimike"` -solmu koodiarvoineen. Säilytetään koodi,
  // jotta kytkös voidaan johtaa myös silloin kun `kuvaus` on tyhjä.
  if (node.tutkintonimike?.arvo != null) {
    out.tutkintonimike = { arvo: node.tutkintonimike.arvo };
  }
  const laajuus = node?.muodostumisSaanto?.laajuus;
  if (laajuus && typeof laajuus === "object") {
    const l: Karsittu = {};
    if (typeof laajuus.minimi === "number") l.minimi = laajuus.minimi;
    if (typeof laajuus.maksimi === "number") l.maksimi = laajuus.maksimi;
    if (Object.keys(l).length > 0) out.muodostumisSaanto = { laajuus: l };
  }
  if (Array.isArray(node.osat)) out.osat = node.osat.map(trimRakenneNode);
  return out;
}

/** Karsi yksi suoritustapa (vain rakennepuun sisältävä). */
function trimSuoritustapa(st: RaakaSuoritustapa): Karsittu {
  const out: Karsittu = {};
  if (st.suoritustapakoodi != null) out.suoritustapakoodi = st.suoritustapakoodi;
  if (st.laajuusYksikko != null) out.laajuusYksikko = st.laajuusYksikko;
  if (st.rakenne) out.rakenne = trimRakenneNode(st.rakenne);
  if (Array.isArray(st.tutkinnonOsaViitteet)) {
    out.tutkinnonOsaViitteet = st.tutkinnonOsaViitteet.map(trimViite);
  }
  if (Array.isArray(st.tutkinnonOsat)) out.tutkinnonOsat = st.tutkinnonOsat.map(trimOsa);
  return out;
}

/** Karsi tutkintonimike (`tutkintonimikkeet[]`). */
function trimTutkintonimike(raaka: unknown): unknown {
  const t = raakaObjekti<RaakaTutkintonimike>(raaka);
  if (!t) return raaka;
  const out: Karsittu = {};
  if (t.tutkintonimikeArvo != null) out.tutkintonimikeArvo = t.tutkintonimikeArvo;
  out.osaamisalaArvo = t.osaamisalaArvo ?? null;
  const nimi = pickLocalized(t.nimi);
  if (nimi) out.nimi = nimi;
  if (t.tutkintonimike?.arvo != null) out.tutkintonimike = { arvo: t.tutkintonimike.arvo };
  return out;
}

/** Karsi osaamisala (`osaamisalat[]`). */
function trimOsaamisala(raaka: unknown): unknown {
  const o = raakaObjekti<RaakaOsaamisala>(raaka);
  if (!o) return raaka;
  const out: Karsittu = {};
  if (o.arvo != null) out.arvo = o.arvo;
  const nimi = pickLocalized(o.nimi);
  if (nimi) out.nimi = nimi;
  return out;
}

/**
 * Karsi koko peruste vain tarvittaviin kenttiin. Tulos on samanmuotoinen kuin
 * raaka ePerusteet-vastaus niiltä osin kuin `eperusteetService`-mapperit sitä
 * lukevat, joten sen voi syöttää lukupolulle sellaisenaan.
 */
export function trimPerusteData(syote: unknown): unknown {
  const raw = raakaObjekti<RaakaPeruste>(syote);
  if (!raw) return syote;
  const out: Karsittu = {
    id: raw.id ?? null,
  };
  const nimi = pickLocalized(raw.nimi);
  if (nimi) out.nimi = nimi;
  if (raw.diaarinumero != null) out.diaarinumero = raw.diaarinumero;
  // Koski-opiskeluoikeus viittaa siihen perusteversioon,
  // joka oli voimassa opintojen alkaessa, joten AHOT-täsmäytys tarvitsee myös
  // korvattujen perusteiden diaarit ja koulutuskoodin.
  const onMerkkijono = (x: unknown): x is string => typeof x === "string";
  if (Array.isArray(raw.korvattavatDiaarinumerot)) {
    const korvattavat = raakaTaulukko<unknown>(raw.korvattavatDiaarinumerot).filter(onMerkkijono);
    if (korvattavat.length > 0) out.korvattavatDiaarinumerot = korvattavat;
  }
  if (raw.koulutuskoodiArvo != null) out.koulutuskoodiArvo = raw.koulutuskoodiArvo;
  if (Array.isArray(raw.koulutukset)) {
    const koulutukset = raakaTaulukko<{ koulutuskoodiArvo?: unknown }>(raw.koulutukset)
      .map((k) => k?.koulutuskoodiArvo)
      .filter(onMerkkijono)
      .map((koulutuskoodiArvo) => ({ koulutuskoodiArvo }));
    if (koulutukset.length > 0) out.koulutukset = koulutukset;
  }
  if (raw.koulutustyyppi != null) out.koulutustyyppi = raw.koulutustyyppi;
  if (raw.voimassaoloAlkaa != null) out.voimassaoloAlkaa = raw.voimassaoloAlkaa;
  if (raw.voimassaoloLoppuu != null) out.voimassaoloLoppuu = raw.voimassaoloLoppuu;
  if (raw.laajuusYksikko != null) out.laajuusYksikko = raw.laajuusYksikko;
  if (raw.tila != null) out.tila = raw.tila;
  // Perusteen yleiskuvaukset tutkinnon suorittaneen osaamisesta ja
  // työtehtävistä annetaan haastattelun kehotteisiin työelämän sanaston
  // lähteeksi. Tekstit koskevat koko tutkintoa, eivät yksittäistä osaamisalaa.
  const suorittaneenOsaaminen = pickLocalized(raw.suorittaneenOsaaminen);
  if (suorittaneenOsaaminen) out.suorittaneenOsaaminen = suorittaneenOsaaminen;
  const tyotehtavat = pickLocalized(raw.tyotehtavatJoissaVoiToimia);
  if (tyotehtavat) out.tyotehtavatJoissaVoiToimia = tyotehtavat;
  if (Array.isArray(raw.tutkintonimikkeet)) {
    out.tutkintonimikkeet = raw.tutkintonimikkeet.map(trimTutkintonimike);
  }
  if (Array.isArray(raw.osaamisalat)) out.osaamisalat = raw.osaamisalat.map(trimOsaamisala);
  if (Array.isArray(raw.tutkinnonOsaViitteet)) {
    out.tutkinnonOsaViitteet = raw.tutkinnonOsaViitteet.map(trimViite);
  }
  if (Array.isArray(raw.tutkinnonOsat)) out.tutkinnonOsat = raw.tutkinnonOsat.map(trimOsa);
  // Säilytä vain rakennepuun sisältävä suoritustapa (reformi etusijalla).
  const suoritustavat = raakaTaulukko<RaakaSuoritustapa>(raw.suoritustavat);
  const withRakenne =
    suoritustavat.find((s) => s?.suoritustapakoodi === "reformi" && s?.rakenne) ??
    suoritustavat.find((s) => s?.rakenne);
  if (withRakenne) out.suoritustavat = [trimSuoritustapa(withRakenne)];
  return out;
}

/**
 * Karsi TOTSU-aineisto (eperusteet-amosaa opetussuunnitelma) vain `oma`-
 * tyyppisten tutkinnon osien tarvittaviin kenttiin.
 */
export function trimTotsuData(syote: unknown): unknown {
  const raw = raakaObjekti<RaakaTotsu>(syote);
  if (!raw) return syote;
  const osat = raakaTaulukko<RaakaTotsuOsa>(raw.tutkinnonOsat);
  const out: Karsittu = {
    tutkinnonOsat: osat
      .filter((item): item is RaakaTotsuOsa => item?.tosa?.tyyppi === "oma")
      .map((item) => {
        const o: Karsittu = {};
        if (item.id != null) o.id = item.id;
        if (item.koodiArvo != null) o.koodiArvo = item.koodiArvo;
        const oma = item?.tosa?.omatutkinnonosa;
        const tosa: Karsittu = { tyyppi: "oma" };
        if (oma && typeof oma === "object") {
          const omaOut: Karsittu = {};
          if (oma.koodi != null) omaOut.koodi = oma.koodi;
          if (oma.laajuus != null) omaOut.laajuus = oma.laajuus;
          const ka = trimKohdealueet(oma?.ammattitaitovaatimukset?.kohdealueet);
          if (ka) omaOut.ammattitaitovaatimukset = { kohdealueet: ka };
          tosa.omatutkinnonosa = omaOut;
        }
        o.tosa = tosa;
        const nimi = pickLocalized(item?.tekstiKappale?.nimi);
        if (nimi) o.tekstiKappale = { nimi };
        return o;
      }),
  };
  if (raw.nimi) {
    const nimi = pickLocalized(raw.nimi);
    if (nimi) out.nimi = nimi;
  }
  // TOTSUn omistava koulutustoimija (oppilaitos) hallinta-UI:n lukutilaan.
  if (raw.koulutustoimija?.nimi) {
    const ktNimi = pickLocalized(raw.koulutustoimija.nimi);
    if (ktNimi) out.koulutustoimija = { nimi: ktNimi };
  }
  // Toteuttamissuunnitelman voimaantulo-/voimassaoloLoppuu-päivät (epoch ms)
  // hallinta-UI:n lukutilaan. `voimassaoloLoppuu` voi olla null (toistaiseksi).
  if (typeof raw.voimaantulo === "number") out.voimaantulo = raw.voimaantulo;
  if (typeof raw.voimassaoloLoppuu === "number") out.voimassaoloLoppuu = raw.voimassaoloLoppuu;
  return out;
}
