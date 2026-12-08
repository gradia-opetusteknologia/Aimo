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
 * Pääkäyttäjän tutkintojen hallinnan jaetut mallit. Käytetään sekä
 * ProcessingAppin sisäisissä admin-rajapinnoissa että UIAppin BFF-kerroksessa
 * ja admin-UI:ssa. ePerusteet/TOTSU-aineistosta välitetään vain Aimon
 * tarvitsemat kentät.
 */

import { z } from "zod";
import { LocalizedString } from "./language";

/**
 * Viimeisimmän ePerusteet/TOTSU-haun tila. `never` = ei vielä haettu, `ok` =
 * onnistui (tallennus sallittu), `error` = epäonnistui.
 */
export const HakuStatus = z.enum(["ok", "error", "never"]);
export type HakuStatus = z.infer<typeof HakuStatus>;

/**
 * Profiilin nimen enimmäispituus merkkeinä per kieli. Suojaa UI-syötteen, REST-
 * validoinnin ({@link ProfiilinNimi}) ja sitä kautta tietokannan (jsonb)
 * kohtuuttoman pitkiltä nimiltä. Sama vakio jaetaan UI:lle (maxLength).
 */
export const MAX_PROFIILI_NIMI_PITUUS = 128;

/**
 * Profiilin nimi (monikielinen): kuten {@link LocalizedString}, mutta jokainen
 * kielikohtainen arvo on rajattu {@link MAX_PROFIILI_NIMI_PITUUS} merkkiin.
 *
 * Suomenkielinen nimi on pakollinen, koska se toimii oletuksena kaikille
 * kielille: jos ruotsin- tai englanninkielistä käännöstä ei ole annettu,
 * {@link resolveLocalizedString} putoaa suomeen. Käännökset ovat vapaaehtoisia
 * ja tyhjä syöte normalisoidaan `undefined`ksi, jottei tietokantaan päädy
 * tyhjiä kielikohtaisia arvoja.
 */
const vapaaehtoinenKaannos = z
  .string()
  .trim()
  .max(MAX_PROFIILI_NIMI_PITUUS)
  .optional()
  .transform((v) => (v ? v : undefined));

export const ProfiilinNimi = z.object({
  fi: z.string().trim().min(1).max(MAX_PROFIILI_NIMI_PITUUS),
  sv: vapaaehtoinenKaannos,
  en: vapaaehtoinenKaannos,
});
export type ProfiilinNimi = z.infer<typeof ProfiilinNimi>;

/**
 * Lähdeaineiston päivitystarkistus. `paikallinenLahdePaivitettyAt` on Aimon
 * tietokantaan tallennettu OPH-leima, `uusinLahdePaivitettyAt` on tarkistushetken
 * rajapintaleima. Molemmat ovat OPH:n epoch-ms-aikaleimoja.
 */
export const LahdePaivitysTarkistus = z.object({
  paikallinenLahdePaivitettyAt: z.number().int().nullable(),
  uusinLahdePaivitettyAt: z.number().int().nullable(),
  paivitysSaatavilla: z.boolean().nullable(),
  tarkistettuAt: z.string().nullable(),
  virhe: z.string().nullable(),
});
export type LahdePaivitysTarkistus = z.infer<typeof LahdePaivitysTarkistus>;

/**
 * Tutkinnon voimassaolotila katalogissa/listassa:
 * - `aktiivinen`: voimassa nyt
 * - `vanhentunut`: `voimassaoloLoppuu` jo mennyt
 * - `poistunut`: ePerusteet-tila poistettu/luonnos
 */
export const TutkintoTila = z.enum(["aktiivinen", "vanhentunut", "poistunut"]);
export type TutkintoTila = z.infer<typeof TutkintoTila>;

/**
 * Ammatillisen tutkinnon tyyppi. Vastaa ePerusteet-/OPH-koodiston
 * `koulutustyyppi`-koodeja: `koulutustyyppi_1` = perustutkinto (PT),
 * `koulutustyyppi_11` = ammattitutkinto (AT), `koulutustyyppi_12` =
 * erikoisammattitutkinto (EAT).
 */
export const Koulutustyyppi = z.enum([
  "perustutkinto",
  "ammattitutkinto",
  "erikoisammattitutkinto",
]);
export type Koulutustyyppi = z.infer<typeof Koulutustyyppi>;

/** Pakollisuusluokat. */
export const PakollisuusLuokka = z.enum([
  "yhteinen_pakollinen",
  "osaamisala_pakollinen",
  "valinnainen",
  "tuntematon",
]);
export type PakollisuusLuokka = z.infer<typeof PakollisuusLuokka>;

// -----------------------------------------------------------------------------
// Katalogihaku (wizard sivu 1) — ePerusteet ja TOTSU
// -----------------------------------------------------------------------------

/** Yksi ePerusteet-katalogin osuma (perus-, ammatti- tai erikoisammattitutkinto). */
export const TutkintoKatalogiItem = z.object({
  id: z.string(),
  nimi: LocalizedString,
  diaarinumero: z.string().nullable(),
  voimassaoloAlkaa: z.number().int().nullable(),
  voimassaoloLoppuu: z.number().int().nullable(),
  tila: TutkintoTila,
  /** Tutkinnon tyyppi (PT/AT/EAT); `null` jos ePerusteet ei palauta tyyppiä. */
  koulutustyyppi: Koulutustyyppi.nullable(),
  /** `true` jos tutkinto on jo lisätty konfiguraatioon. */
  joLisatty: z.boolean(),
});
export type TutkintoKatalogiItem = z.infer<typeof TutkintoKatalogiItem>;

export const TutkintoKatalogiResponse = z.object({
  items: z.array(TutkintoKatalogiItem),
  kokonaismaara: z.number().int(),
  sivu: z.number().int(),
  sivukoko: z.number().int(),
});
export type TutkintoKatalogiResponse = z.infer<typeof TutkintoKatalogiResponse>;

/** Yksi TOTSU-katalogin osuma (eperusteet-amosaa opetussuunnitelma). */
export const TotsuKatalogiItem = z.object({
  id: z.string(),
  nimi: LocalizedString,
  perusteId: z.string().nullable(),
  organisaatio: z.string().nullable(),
});
export type TotsuKatalogiItem = z.infer<typeof TotsuKatalogiItem>;

export const TotsuKatalogiResponse = z.object({
  items: z.array(TotsuKatalogiItem),
  kokonaismaara: z.number().int(),
  sivu: z.number().int(),
  sivukoko: z.number().int(),
});
export type TotsuKatalogiResponse = z.infer<typeof TotsuKatalogiResponse>;

// -----------------------------------------------------------------------------
// Konfiguraation yksityiskohdat (wizard + muokkaus)
// -----------------------------------------------------------------------------

/** Yksi osaamisala valintatilan kera. */
export const AdminOsaamisala = z.object({
  koodiArvo: z.string(),
  nimi: LocalizedString,
  kaytossa: z.boolean(),
});
export type AdminOsaamisala = z.infer<typeof AdminOsaamisala>;

/** Yksi tutkinnon osa valintatilan kera. */
export const AdminTutkinnonOsa = z.object({
  tutkinnonOsaId: z.number().int().nullable(),
  koodiArvo: z.string(),
  nimi: LocalizedString,
  laajuus: z.number().nullable(),
  pakollisuus: PakollisuusLuokka,
  osaamisalaKoodi: z.string().nullable(),
  kaytossa: z.boolean(),
});
export type AdminTutkinnonOsa = z.infer<typeof AdminTutkinnonOsa>;

/**
 * Yksi tutkintonimike valintatilan kera. `id` on komposiitti
 * `"<osaamisalaKoodi>:<tutkintonimikeArvo>"`, koska sama nimike voi esiintyä
 * usean osaamisalan alla erillisinä valittavina pareina (esim. PT:n Maatalous,
 * Media-ala, Sote, Taideteollisuus). `osaamisalaKoodi = null` litteälle
 * (osaamisalattomalle) nimikkeelle.
 */
export const AdminTutkintonimike = z.object({
  id: z.string(),
  nimi: LocalizedString,
  tutkintonimikeArvo: z.string(),
  osaamisalaKoodi: z.string().nullable(),
  kaytossa: z.boolean(),
});
export type AdminTutkintonimike = z.infer<typeof AdminTutkintonimike>;

/** Tutkinnon osat ryhmiteltyna pakollisuuden mukaan (wizard sivu 2). */
export const TutkinnonOsaRyhma = z.object({
  pakollisuus: PakollisuusLuokka,
  /** Osaamisalakohtaisille ryhmille osaamisalan koodiarvo, muutoin null. */
  osaamisalaKoodi: z.string().nullable(),
  nimi: LocalizedString,
  /**
   * `true` = yhteiset tutkinnon osat (YTO) -ryhmä. Osia voi rajata pois kuten
   * muitakin; lippu erottaa ryhmän wizardissa ja lukunäkymässä.
   */
  aina: z.boolean(),
  /**
   * `true` = oppilaitoksen paikalliset tutkinnon osat (TOTSU): tulevat valitusta
   * toteuttamissuunnitelmasta. Osia voi rajata pois; lippu erottaa lähteen YTO:ista.
   */
  totsu: z.boolean().optional(),
  osat: z.array(AdminTutkinnonOsa),
});
export type TutkinnonOsaRyhma = z.infer<typeof TutkinnonOsaRyhma>;

/** Profiilin täydet tiedot wizardia/muokkausta varten. */
export const ProfiiliDetail = z.object({
  /** Perusteen (tutkinnon) id. */
  id: z.string(),
  /** Profiilin surrogaattitunniste; `null` esikatselussa/luonnissa. */
  profiiliId: z.number().int().nullable(),
  /** Pääkäyttäjän antama profiilin nimi (monikielinen). */
  profiilinNimi: LocalizedString,
  /** Tutkinnon (perusteen) lokalisoitu nimi ePerusteista. */
  nimi: LocalizedString,
  diaarinumero: z.string().nullable(),
  /** Tutkinnon tyyppi (PT/AT/EAT); `null` jos ePerusteet ei palauta tyyppiä. */
  koulutustyyppi: Koulutustyyppi.nullable(),
  totsuId: z.string().nullable(),
  totsuNimi: LocalizedString.nullable(),
  /** TOTSUn omistava koulutustoimija/oppilaitos; `null` jos ei tiedossa. */
  totsuOrganisaatio: LocalizedString.nullable(),
  /** Toteuttamissuunnitelman (TOTSU) voimaantulopäivä (epoch ms). */
  totsuVoimaantulo: z.number().int().nullable(),
  /** Toteuttamissuunnitelman (TOTSU) voimassaolon päättymispäivä (epoch ms); null = toistaiseksi. */
  totsuVoimassaoloLoppuu: z.number().int().nullable(),
  voimassaoloAlkaa: z.number().int().nullable(),
  voimassaoloLoppuu: z.number().int().nullable(),
  tila: TutkintoTila,
  osaamisalat: z.array(AdminOsaamisala),
  tutkintonimikkeet: z.array(AdminTutkintonimike),
  ryhmat: z.array(TutkinnonOsaRyhma),
  hakuStatus: HakuStatus,
  hakuVirhe: z.string().nullable(),
  /** Perusteen (ePerusteet) viimeisin hakuhetki (ISO). */
  haettuAt: z.string().nullable(),
  /** OPH:n perustedatan viimeisin julkaisu-/muokkausleima (epoch ms). */
  perusteLahdePaivitettyAt: z.number().int().nullable(),
  /**
   * Toteuttamissuunnitelman (ePerusteet-AMOSAA) viimeisin hakuhetki (ISO).
   * `null` jos TOTSUa ei ole valittu tai sitä ei ole vielä haettu. Erillinen
   * `haettuAt`:sta, koska peruste ja TOTSU päivitetään omilla napeillaan.
   */
  totsuHaettuAt: z.string().nullable(),
  /** OPH:n TOTSU-datan viimeisin julkaisu-/muokkausleima (epoch ms). */
  totsuLahdePaivitettyAt: z.number().int().nullable(),
  /** `true` muokkauksessa: peruste on lukittu (ei vaihdettavissa). */
  lukittu: z.boolean(),
});
export type ProfiiliDetail = z.infer<typeof ProfiiliDetail>;

/**
 * Yksi profiili tutkinnon alla (lista-/hallintanäkymä). Profiili sisältää vain
 * nimen ja osaamisala-/osa-/nimikevalintojen lukumäärät; TOTSU ja hakutila ovat
 * tutkinnon tasolla (ks. {@link AdminTutkintoListItem}).
 */
export const AdminProfiiliListItem = z.object({
  profiiliId: z.number().int(),
  nimi: LocalizedString,
  /** Profiilin järjestysnumero tutkinnon sisällä (pienempi = ylempänä). */
  jarjestys: z.number().int(),
  osaamisalatKaytossa: z.number().int(),
  osaamisalatYhteensa: z.number().int(),
  tutkintonimikkeetKaytossa: z.number().int(),
  tutkintonimikkeetYhteensa: z.number().int(),
  osatKaytossa: z.number().int(),
  osatYhteensa: z.number().int(),
});
export type AdminProfiiliListItem = z.infer<typeof AdminProfiiliListItem>;

/** Yksi rivi tutkintolistassa; sisältää tutkinnon profiilit. */
export const AdminTutkintoListItem = z.object({
  id: z.string(),
  nimi: LocalizedString,
  diaarinumero: z.string().nullable(),
  /** Tutkinnon tyyppi (PT/AT/EAT); `null` vanhoille riveille joille tyyppiä ei ole vielä tallennettu. */
  koulutustyyppi: Koulutustyyppi.nullable(),
  voimassaoloAlkaa: z.number().int().nullable(),
  voimassaoloLoppuu: z.number().int().nullable(),
  tila: TutkintoTila,
  haettuAt: z.string().nullable(),
  perusteLahdePaivitettyAt: z.number().int().nullable(),
  hakuStatus: HakuStatus,
  hakuVirhe: z.string().nullable(),
  /** Tutkinnon (jaettu) TOTSU; `null` jos TOTSUa ei ole valittu. */
  totsuId: z.string().nullable(),
  totsuNimi: LocalizedString.nullable(),
  totsuHaettuAt: z.string().nullable(),
  totsuLahdePaivitettyAt: z.number().int().nullable(),
  profiilit: z.array(AdminProfiiliListItem),
});
export type AdminTutkintoListItem = z.infer<typeof AdminTutkintoListItem>;

export const AdminTutkintoListResponse = z.array(AdminTutkintoListItem);
export type AdminTutkintoListResponse = z.infer<typeof AdminTutkintoListResponse>;

export const TutkintoPaivitysTarkistus = z.object({
  id: z.string(),
  peruste: LahdePaivitysTarkistus,
  totsu: LahdePaivitysTarkistus.nullable(),
});
export type TutkintoPaivitysTarkistus = z.infer<typeof TutkintoPaivitysTarkistus>;

// -----------------------------------------------------------------------------
// Tallennuspyyntö
// -----------------------------------------------------------------------------

/** Yksi käyttöön valittu (osaamisala, nimike) -pari. */
export const TutkintonimikeValinta = z.object({
  tutkintonimikeArvo: z.string(),
  osaamisalaKoodi: z.string().nullable(),
});
export type TutkintonimikeValinta = z.infer<typeof TutkintonimikeValinta>;

/**
 * Profiilin tallennuspyyntö (luonti & muokkaus). `id` = perusteen (tutkinnon)
 * id; `profiiliId` = muokattavan profiilin tunniste tai `null`/puuttuu uudelle
 * profiilille. `profiilinNimi` = pääkäyttäjän antama monikielinen nimi.
 * `osaamisalaKoodit` = käyttöön valitut osaamisalat (checkbox).
 * `kaytossaOsaKoodit` = käytössä olevat tutkinnon osat (`koodiArvo`), mukaan
 * lukien YTO- ja TOTSU-osat. `tutkintonimikkeet` = käyttöön valitut
 * (osaamisala, nimike) -parit.
 */
export const ProfiiliSave = z.object({
  id: z.string().regex(/^\d+$/, "Virheellinen perusteId"),
  profiiliId: z
    .number()
    .int()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  profiilinNimi: ProfiilinNimi,
  osaamisalaKoodit: z.array(z.string()),
  kaytossaOsaKoodit: z.array(z.string()),
  tutkintonimikkeet: z
    .array(TutkintonimikeValinta)
    .optional()
    .transform((v) => v ?? []),
});
export type ProfiiliSave = z.infer<typeof ProfiiliSave>;

/**
 * Tutkinnon (perusteen) luontipyyntö. Tutkinto luodaan valitsemalla peruste ja
 * valinnainen TOTSU-toteuttamissuunnitelma; nämä ovat tutkinnon tasolla eikä
 * niitä voi enää muuttaa luonnin jälkeen (vain ePerusteet-päivitys). Profiilit
 * lisätään tutkinnolle erikseen {@link ProfiiliSave}-pyynnöllä.
 */
export const TutkintoSave = z.object({
  perusteId: z.string().regex(/^\d+$/, "Virheellinen perusteId"),
  totsuId: z
    .string()
    .regex(/^\d+$/)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});
export type TutkintoSave = z.infer<typeof TutkintoSave>;

/**
 * Profiilien uudelleenjärjestelypyyntö. `tutkintoId` = perusteen (tutkinnon) id;
 * `jarjestys` = profiilien id:t haluttuun näyttöjärjestykseen (ensimmäinen
 * ylimmäs). Lista korvaa kaikkien tutkinnon (aktiivisten) profiilien
 * järjestysnumerot. Heijastuu sekä admin- että opiskelija-UI:hin.
 */
export const ProfiiliJarjestysSave = z.object({
  tutkintoId: z.string().regex(/^\d+$/, "Virheellinen perusteId"),
  jarjestys: z.array(z.number().int()).min(1),
});
export type ProfiiliJarjestysSave = z.infer<typeof ProfiiliJarjestysSave>;

// -----------------------------------------------------------------------------
// Päivitys-diff (ePerusteet-päivityksen esikatselu)
// -----------------------------------------------------------------------------

/** Yksi diff-rivi: koodi + lokalisoitu nimi. */
export const PaivitysDiffKohdeRivi = z.object({
  koodi: z.string(),
  nimi: LocalizedString,
});
export type PaivitysDiffKohdeRivi = z.infer<typeof PaivitysDiffKohdeRivi>;

/** Yhden kohdetyypin (osaamisalat/osat/nimikkeet) lisätyt ja poistetut rivit. */
export const PaivitysDiffKohde = z.object({
  lisatyt: z.array(PaivitysDiffKohdeRivi),
  poistetut: z.array(PaivitysDiffKohdeRivi),
});
export type PaivitysDiffKohde = z.infer<typeof PaivitysDiffKohde>;

/** Yksittäisen metatiedon muutos (ennen → jälkeen). */
export const PaivitysDiffMuutos = z.object({
  ennen: z.string().nullable(),
  jalkeen: z.string().nullable(),
});
export type PaivitysDiffMuutos = z.infer<typeof PaivitysDiffMuutos>;

/**
 * Lähdeversion aikaleimat (epoch ms): `vanha` on tutkintoon paikallisesti
 * tallennetun kopion lähdeversioleima ja `uusi` tuoreen ePerusteet-haun
 * lähdeversioleima. `null` jos leimaa ei ole saatavilla.
 */
export const PaivitysDiffAikaleimat = z.object({
  vanha: z.number().nullable(),
  uusi: z.number().nullable(),
});
export type PaivitysDiffAikaleimat = z.infer<typeof PaivitysDiffAikaleimat>;

/**
 * TOTSU-puolen (toteuttamissuunnitelman) muutokset diffissä. Erotettu perusteen
 * muutoksista, jotta UI voi näyttää tutkinnon (perusteen) ja TOTSUn muutokset
 * omina sarakkeinaan. `null` koko kentän tasolla jos tutkinnolla ei ole TOTSUa.
 */
export const PaivitysDiffTotsu = z.object({
  /** TOTSUn paikalliset tutkinnon osat (lisätyt/poistetut). */
  tutkinnonOsat: PaivitysDiffKohde,
  /** TOTSUn nimimuutos (ennen → jälkeen) tai `null`. */
  nimi: PaivitysDiffMuutos.nullable(),
  /** TOTSUn voimassaolon päättymispäivän muutos (ennen → jälkeen) tai `null`. */
  voimassaoloLoppuu: PaivitysDiffMuutos.nullable(),
  /** TOTSUn lähdeversion aikaleimat (vanha → uusi). */
  aikaleimat: PaivitysDiffAikaleimat,
});
export type PaivitysDiffTotsu = z.infer<typeof PaivitysDiffTotsu>;

/**
 * ePerusteet-päivityksen itemoitu diff. Muutokset on jaettu lähteen mukaan:
 * tutkinnon (perusteen) muutokset ovat juuritasolla (`osaamisalat`,
 * `tutkinnonOsat`, `tutkintonimikkeet`, `metatiedot`) ja TOTSUn omat muutokset
 * `totsu`-kentässä. Näin UI voi esittää ne erikseen (vasen = tutkinto, oikea =
 * TOTSU). Lasketaan vertaamalla tallennettua tutkinto-/TOTSU-dataa tuoreeseen
 * ePerusteet-hakuun; ei kirjoita tietokantaan.
 */
export const TutkintoPaivitysDiff = z.object({
  /** Perusteen (tutkinnon) id. */
  id: z.string(),
  /** Perusteen osaamisalat (lisätyt/poistetut). */
  osaamisalat: PaivitysDiffKohde,
  /** Perusteen tutkinnon osat (ei YTO eikä TOTSU). */
  tutkinnonOsat: PaivitysDiffKohde,
  /** Perusteen tutkintonimikkeet (lisätyt/poistetut). */
  tutkintonimikkeet: PaivitysDiffKohde,
  metatiedot: z.object({
    nimi: PaivitysDiffMuutos.nullable(),
    diaarinumero: PaivitysDiffMuutos.nullable(),
    voimassaoloLoppuu: PaivitysDiffMuutos.nullable(),
  }),
  /** Perusteen lähdeversion aikaleimat (vanha → uusi). */
  aikaleimat: PaivitysDiffAikaleimat,
  /** TOTSUn muutokset; `null` jos tutkinnolla ei ole TOTSUa. */
  totsu: PaivitysDiffTotsu.nullable(),
  /** `true` jos mikään ei muuttuisi (peruste & TOTSU jo ajan tasalla). */
  eiMuutoksia: z.boolean(),
  /** Haun virhe jos ePerusteet-haku epäonnistui, muutoin `null`. */
  virhe: z.string().nullable(),
});
export type TutkintoPaivitysDiff = z.infer<typeof TutkintoPaivitysDiff>;
