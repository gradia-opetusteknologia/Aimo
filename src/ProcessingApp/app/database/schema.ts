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

import type { LocalizedString } from "@ostu/models";
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// `json`-tyyppiä ei enää tarvita: keskeneräiset istunnot ja raportit käyttävät
// `jsonb`-saraketta (istunnon_tila, raportit). Vanha `haastattelut`-taulu on
// korvattu näillä.

const bytea = customType<{ data: Buffer }>({
  dataType() {
    return "bytea";
  },
});

/**
 * Käyttäjätaulu: mappaus `EntraOid → AimoUserId`. Kaikki
 * käyttäjäkohtainen data viittaa tähän pysyvällä `aimo_user_id`-avaimella.
 */
export const aimoUsers = pgTable("aimo_users", {
  aimoUserId: uuid("aimo_user_id").primaryKey().defaultRandom(),
  entraOid: text("entra_oid").notNull().unique(),
  entraUpn: text("entra_upn"),
  // Kaksi erillistä kielivalintaa, jotka säilyvät istuntojen yli:
  // `ui_kieli` = käyttöliittymän kieli (SSR-oletus), `kysely_kieli` = viimeksi
  // valittu kyselyn/raportin kieli (Aloita kysely -sivun oletus). Molemmat
  // NULL kunnes käyttäjä on valinnut.
  uiKieli: varchar("ui_kieli", { length: 2 }),
  kyselyKieli: varchar("kysely_kieli", { length: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Käyttäjäprofiiliin muistetut esitiedot: korkeintaan yksi rivi per käyttäjä.
 *
 * Erotettu `istunnon_tila`:sta elinkaaren takia. Istunto poistetaan raportin
 * valmistuessa, jolloin esitietolomakkeen sisältö katoaisi ja
 * seuraava kysely alkaisi tyhjästä. Tämä rivi säilyy `aimo_users`-rivin
 * mukana, eli `AIMO_USER_RETENTION_DAYS`:n verran viimeisimmästä
 * kirjautumisesta — retentio hoituu `ON DELETE CASCADE`:lla, eikä
 * siivousjobiin tarvita omaa vaihetta.
 *
 * `esitiedot` on `OpiskelijaProfiili` ilman `liittyyTutkintoon`-merkintöjä:
 * ne ovat arvio suhteessa kohdetutkintoon ja muodostetaan aina uudelleen
 * Yhteenveto-sivulla.
 */
export const kayttajanEsitiedot = pgTable("kayttajan_esitiedot", {
  aimoUserId: uuid("aimo_user_id")
    .primaryKey()
    .references(() => aimoUsers.aimoUserId, { onDelete: "cascade" }),
  esitiedot: jsonb("esitiedot"),
  // Viimeksi käytetty tutkinto (peruste-id). Esivalitaan uudessa kyselyssä vain,
  // jos se löytyy yhä opiskelijalle näytettävästä luettelosta.
  // Profiilia, osaamisalaa tai tutkintonimikettä ei muisteta.
  tutkintoId: integer("tutkinto_id"),
  // Kasvatetaan kun `OpiskelijaProfiili` muuttuu yhteensopimattomasti; vanhempi
  // versio jätetään esitäyttämättä (ks. ESITIEDOT_SKEEMA_VERSIO).
  skeemaVersio: integer("skeema_versio").notNull().default(1),
  paivitettyAt: timestamp("paivitetty_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Keskeneräinen istunto: korkeintaan yksi rivi per käyttäjä. Avaimena
 * `omistaja_aimo_user_id` (esitietoluonnos syntyy ennen LangGraph-säiettä,
 * joten `thread_id` voi olla NULL ja asetetaan vasta haastattelun alkaessa).
 */
export const istunnonTila = pgTable("istunnon_tila", {
  omistajaAimoUserId: uuid("omistaja_aimo_user_id")
    .primaryKey()
    .references(() => aimoUsers.aimoUserId, { onDelete: "cascade" }),
  threadId: text("thread_id").unique(),
  vaihe: varchar("vaihe", { length: 16 }).notNull(),
  kieli: varchar("kieli", { length: 2 }).notNull(),
  // Valittu tutkinto (peruste-id) — säilytetään näyttöä/tilastointia varten.
  tutkintoId: integer("tutkinto_id"),
  // Valittu profiili (`tutkintoprofiili.id`): ratkaisee käytettävän
  // tutkintokonfiguraation. NULL kunnes opiskelija on valinnut profiilin.
  profiiliId: bigint("profiili_id", { mode: "number" }),
  osaamisalaKoodi: varchar("osaamisala_koodi", { length: 8 }),
  // Opiskelijan valitsema tutkintonimike (koodiarvo). Tallennetaan
  // luonnokseen, jotta valinta palautuu keskeneräisen istunnon jatkossa.
  tutkintonimikeKoodi: varchar("tutkintonimike_koodi", { length: 16 }),
  // Esitietolomakkeen viimeksi avoinna ollut sivu: tallennetaan
  // `View`-enumin nimi (esim. "LuvatKortit"), jotta luonnoksesta jatkaminen vie
  // oikeaan vaiheeseen. NULL kunnes esitietolomake on tallennettu.
  esitietolomakeSivu: varchar("esitietolomake_sivu", { length: 32 }),
  esitietolomake: jsonb("esitietolomake"),
  suunnitelma: jsonb("suunnitelma"),
  historia: jsonb("historia"),
  tunnistetutOsaamiset: jsonb("tunnistetut_osaamiset"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Valmis raportti: korkeintaan yksi rivi per käyttäjä. PDF-sarakkeet (`pdf_fi`,
 * `pdf_sv`, `pdf_en`) täytetään, kun UIApp on rendannut raportin kaikilla
 * kolmella kielellä (`PUT .../pdf`).
 */
export const raportit = pgTable("raportit", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  omistajaAimoUserId: uuid("omistaja_aimo_user_id")
    .notNull()
    .unique()
    .references(() => aimoUsers.aimoUserId, { onDelete: "cascade" }),
  kohdeTutkintoId: integer("kohde_tutkinto_id").notNull(),
  // Valitun profiilin tunniste (`tutkintoprofiili.id`); `null` historiallisilla
  // riveillä. Jäljitettävyyteen — perusteId-snapshot säilyy `kohdeTutkintoId`:ssä.
  kohdeProfiiliId: bigint("kohde_profiili_id", { mode: "number" }),
  kohdeOsaamisalaKoodi: varchar("kohde_osaamisala_koodi", { length: 8 }),
  alkuperainenKieli: varchar("alkuperainen_kieli", { length: 2 }).notNull(),
  raporttiData: jsonb("raportti_data").notNull(),
  pdfFi: bytea("pdf_fi"),
  pdfSv: bytea("pdf_sv"),
  pdfEn: bytea("pdf_en"),
  valmistunutAt: timestamp("valmistunut_at", { withTimezone: true }).notNull().defaultNow(),
  // Istunnon LangGraph-säie, josta raportti muodostettiin. Säikeen välitila
  // poistetaan raportin tallennuksessa, joten saman säikeen uusintapyyntö
  // tunnistetaan tästä ja saa tallennetun raportin. `null`, jos istuntoa ei ollut.
  lahdeThreadId: text("lahde_thread_id"),
});

export const haastatteluAnalytiikka = pgTable("haastattelu_analytiikka", {
  threadId: text("thread_id").primaryKey(),
  tutkintoId: integer("tutkinto_id").notNull(),
  // Valitun profiilin tunniste (`tutkintoprofiili.id`); `null` historiallisilla
  // riveillä. Tilastot ryhmitellään edelleen perusteen (`tutkinto_id`) mukaan.
  profiiliId: bigint("profiili_id", { mode: "number" }),
  aloitusaika: timestamp("aloitusaika", { withTimezone: true }).notNull().defaultNow(),
  viimeisinAktiivisuus: timestamp("viimeisin_aktiivisuus", { withTimezone: true })
    .notNull()
    .defaultNow(),
  tyokokemusVuodet: numeric("tyokokemus_vuodet", { precision: 5, scale: 1 }),
  kieli: varchar("kieli", { length: 2 }),
  peruskouluVuosi: integer("peruskoulu_vuosi"),
  ammatillinenVuosi: integer("ammatillinen_vuosi"),
  ammatillinenKesken: boolean("ammatillinen_kesken").notNull().default(false),
  lukioVuosi: integer("lukio_vuosi"),
  lukioKesken: boolean("lukio_kesken").notNull().default(false),
  korkeakouluVuosi: integer("korkeakoulu_vuosi"),
  korkeakouluKesken: boolean("korkeakoulu_kesken").notNull().default(false),
  ulkomaanOpinnot: boolean("ulkomaan_opinnot").notNull().default(false),
  tunnistettuTyokokemuksella: boolean("tunnistettu_tyokokemuksella").notNull().default(false),
  tunnistettuKoulutuksella: boolean("tunnistettu_koulutuksella").notNull().default(false),
  tunnistettuMuulla: boolean("tunnistettu_muulla").notNull().default(false),
  muuOsaaminen: boolean("muu_osaaminen").notNull().default(false),
  osaamisalaKoodi: varchar("osaamisala_koodi", { length: 8 }),
  // Tutkinnon identiteetin "snapshot" haastattelun alkaessa: tilastojen
  // nimet eivät saa riippua tutkintokonfiguraation elinkaaresta. `tutkinto_nimi`
  // (lokalisoitu) näytetään tilastoissa; `koulutuskoodi_arvo` on vakaa avain
  // saman tutkinnon versioiden yli (diaarinumero vaihtuu uudistuksissa).
  // Kaikki NULL historiallisilla riveillä, jotka kirjattiin ennen snapshotia.
  tutkintoNimi: jsonb("tutkinto_nimi").$type<LocalizedString>(),
  koulutuskoodiArvo: text("koulutuskoodi_arvo"),
  diaarinumero: text("diaarinumero"),
});

/**
 * Saavutettavuusseloste: pääkäyttäjän muokattavissa oleva
 * monikielinen HTML-sisältö, yksi rivi per kieli (fi/sv/en). Korvaa aiemman
 * `/sharedvolume/saavutettavuusseloste.hjson`-tiedostolähteen.
 * `sisalto_html` on jo sanitoitua (UIAppin tallennuspolku sanitoi ennen
 * kirjoitusta); tyhjä merkkijono on sallittu.
 */
export const saavutettavuusseloste = pgTable(
  "saavutettavuusseloste",
  {
    kieli: varchar("kieli", { length: 2 }).primaryKey(),
    sisaltoHtml: text("sisalto_html").notNull(),
    paivitettyAt: timestamp("paivitetty_at", { withTimezone: true }).notNull().defaultNow(),
    paivittajaAimoUserId: uuid("paivittaja_aimo_user_id").references(() => aimoUsers.aimoUserId, {
      onDelete: "set null",
    }),
  },
  (table) => [
    check("saavutettavuusseloste_kieli_check", sql`${table.kieli} in ('fi', 'sv', 'en')`),
  ],
);

/**
 * Teemoitus: pääkäyttäjän muokattava ulkoasu — värit ja logot.
 * Korvaa aiemman `teema.json`-tiedostolähteen. Singleton-taulu: korkeintaan yksi
 * rivi (`id = 1`). Värit ovat hex-merkkijonoja tai NULL (= käytä sisäänrakennettua
 * oletusta). Logot talletetaan binäärinä (`*_data bytea`) yhdessä mime-tyypin
 * (`*_mime`) kanssa; UIApp toimittaa ne selaimelle/PDF:lle data-URI:na.
 */
export const teema = pgTable(
  "teema",
  {
    id: smallint("id").primaryKey(),
    primaryColor: varchar("primary_color", { length: 7 }),
    topBarBackgroundColor: varchar("top_bar_background_color", { length: 7 }),
    topBarTextColor: varchar("top_bar_text_color", { length: 7 }),
    pageBackground: varchar("page_background", { length: 7 }),
    topbarData: bytea("topbar_data"),
    topbarMime: varchar("topbar_mime", { length: 64 }),
    reportData: bytea("report_data"),
    reportMime: varchar("report_mime", { length: 64 }),
    faviconData: bytea("favicon_data"),
    faviconMime: varchar("favicon_mime", { length: 64 }),
    paivitettyAt: timestamp("paivitetty_at", { withTimezone: true }).notNull().defaultNow(),
    paivittajaAimoUserId: uuid("paivittaja_aimo_user_id").references(() => aimoUsers.aimoUserId, {
      onDelete: "set null",
    }),
  },
  (table) => [check("teema_id_check", sql`${table.id} = 1`)],
);

/**
 * LLM (OpenAI) -asetukset: pääkäyttäjän muokattavat
 * OpenAI-yhteysasetukset. Korvaa aiemmat käynnistysaikaiset ympäristömuuttujat
 * (`OPENAI_ENDPOINT`, `OPENAI_API_KEY`, `OPENAI_CHAT_MODEL`, `OPENAI_THINK_MODEL`,
 * `LLM_TIMEOUT_MULTIPLIER`); env-arvoja käytetään enää ensimmäisen käynnistyksen
 * siemenenä. Singleton-taulu: korkeintaan yksi rivi (`id = 1`).
 * `*_reasoning_effort` on NULL, kun `reasoning`-parametria ei lähetetä lainkaan
 * (esim. ei-päättelevä chat-malli).
 */
export const llmAsetukset = pgTable(
  "llm_asetukset",
  {
    id: smallint("id").primaryKey(),
    endpoint: text("endpoint").notNull(),
    apiKey: text("api_key").notNull(),
    chatModel: varchar("chat_model", { length: 128 }).notNull(),
    chatReasoningEffort: varchar("chat_reasoning_effort", { length: 16 }),
    thinkModel: varchar("think_model", { length: 128 }).notNull(),
    thinkReasoningEffort: varchar("think_reasoning_effort", { length: 16 }),
    timeoutMultiplier: numeric("timeout_multiplier", { precision: 3, scale: 2 }).notNull(),
    paivitettyAt: timestamp("paivitetty_at", { withTimezone: true }).notNull().defaultNow(),
    paivittajaAimoUserId: uuid("paivittaja_aimo_user_id").references(() => aimoUsers.aimoUserId, {
      onDelete: "set null",
    }),
  },
  (table) => [check("llm_asetukset_id_check", sql`${table.id} = 1`)],
);

export const tunnistustulokset = pgTable("tunnistustulokset", {
  id: serial("id").primaryKey(),
  threadId: text("thread_id")
    .notNull()
    .references(() => haastatteluAnalytiikka.threadId, { onDelete: "cascade" }),
  tutkintoId: integer("tutkinto_id").notNull(),
  profiiliId: bigint("profiili_id", { mode: "number" }),
  tutkinnonOsaId: integer("tutkinnon_osa_id"),
  tunnistusTaso: varchar("tunnistus_taso", { length: 32 }).notNull(),
  // Raportin osakohtaisen perustelun kategoriat tilastoja varten: tosi, jos raportilla
  // on kyseisen kategorian perustelu tälle tutkinnon osalle. NULL = ei tietoa
  // (yhteiset tutkinnon osat arvioidaan sääntöpohjaisesti ilman perusteluja,
  // sekä ennen sarakkeiden lisäämistä kirjatut rivit).
  tunnistettuTyokokemuksella: boolean("tunnistettu_tyokokemuksella"),
  tunnistettuOpinnoilla: boolean("tunnistettu_opinnoilla"),
  tunnistettuHarrastuksilla: boolean("tunnistettu_harrastuksilla"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Tutkintokonfiguraatio: pääkäyttäjän hallinnoima lista
 * oppilaitoksessa tarjottavista tutkinnoista. Tutkintokonfiguraatio on
 * puhtaasti tietokantapohjainen. Pääkäyttäjä lisää/muokkaa/poistaa tutkintoja
 * hallinta-UI:n kautta, joka hakee datan ePerusteet/TOTSU-rajapinnasta.
 *
 * ePerusteet/TOTSU-aineistosta talletetaan VAIN Aimon tarvitsemat kentät
 * karsittuna `jsonb`-rakenteena (`tutkinto_data`/`totsu_data`) — ei koko raakaa
 * vastausta. Karsittu rakenne säilyttää ePerusteet-aineiston muodon niiltä
 * osin kuin `eperusteetService`-mapperit sitä lukevat, jolloin lukupolku
 * (haastattelu/raportti) toimii muuttumattomana.
 *
 * `haku_status` kertoo onnistuiko viimeisin ePerusteet-haku (`ok`/`error`),
 * `never` = ei vielä haettu. Muokkausnäkymä sallii tallennuksen vain kun
 * status on `ok`.
 */
export const tutkintokonfiguraatio = pgTable("tutkintokonfiguraatio", {
  id: text("id").primaryKey(),
  diaarinumero: text("diaarinumero"),
  koulutuskoodiArvo: text("koulutuskoodi_arvo"),
  // Tutkinnon tyyppi (PT/AT/EAT), luokiteltuna ePerusteet-koulutustyypistä.
  // `null` vanhoille riveille, joille tyyppiä ei ole vielä tallennettu.
  koulutustyyppi: text("koulutustyyppi"),
  nimiFi: text("nimi_fi"),
  // ePerusteet-aikamerkit epoch-millisekunteina (voimassaolosuodatusta varten).
  voimassaoloAlkaa: bigint("voimassaolo_alkaa", { mode: "number" }),
  voimassaoloLoppuu: bigint("voimassaolo_loppuu", { mode: "number" }),
  // Perusteen (ePerusteet) karsittu data — JAETTU kaikkien profiilien kesken.
  tutkintoData: jsonb("tutkinto_data"),
  haettuAt: timestamp("haettu_at", { withTimezone: true }),
  // OPH:n lähdedatan viimeisin julkaisu-/muokkausleima epoch-millisekunteina.
  perusteLahdePaivitettyAt: bigint("peruste_lahde_paivitetty_at", { mode: "number" }),
  // TOTSU-toteuttamissuunnitelma (ePerusteet-AMOSAA) — JAETTU kaikkien profiilien
  // kesken. Tutkinto (peruste + TOTSU) valitaan kerran luonnissa eikä sitä voi
  // enää vaihtaa; vain ePerusteet-päivitys muuttaa dataa.
  totsuId: text("totsu_id"),
  totsuData: jsonb("totsu_data"),
  totsuHaettuAt: timestamp("totsu_haettu_at", { withTimezone: true }),
  totsuLahdePaivitettyAt: bigint("totsu_lahde_paivitetty_at", { mode: "number" }),
  hakuStatus: varchar("haku_status", { length: 16 }).notNull().default("never"),
  hakuVirhe: text("haku_virhe"),
  luotuAt: timestamp("luotu_at", { withTimezone: true }).notNull().defaultNow(),
  paivitettyAt: timestamp("paivitetty_at", { withTimezone: true }).notNull().defaultNow(),
  paivittajaAimoUserId: uuid("paivittaja_aimo_user_id").references(() => aimoUsers.aimoUserId, {
    onDelete: "set null",
  }),
  // Pehmeä poisto: pääkäyttäjän "Poista" ei poista riviä vaan asettaa
  // tämän aikaleiman. Poistettu tutkinto (ja kaikki sen profiilit) piilotetaan
  // hallinnasta, katalogista ja opiskelijan valinnasta, mutta rivi (ja nimi)
  // säilyy tilastoja varten. `null` = aktiivinen.
  poistettuAt: timestamp("poistettu_at", { withTimezone: true }),
  poistajaAimoUserId: uuid("poistaja_aimo_user_id").references(() => aimoUsers.aimoUserId, {
    onDelete: "set null",
  }),
});

/**
 * Tutkintoprofiili: pääkäyttäjän räätälöimä profiili yhden tutkinnon
 * (perusteen) alle. Sama peruste voi tarjota useita profiileja eri
 * osaamisala-/osakarsinnoilla. Peruste ja TOTSU ovat tutkinnon (perusteen)
 * tasolla; profiili sisältää vain nimen ja osaamisala-/osa-/nimikevalinnat.
 * Opiskelija valitsee tutkinnon ja sen jälkeen profiilin; haastattelu, istunto
 * ja raportti viittaavat profiiliin (`id`). Pehmeä poisto (`poistettuAt`)
 * piilottaa profiilin; tutkinnon poisto piilottaa kaikki sen profiilit.
 */
export const tutkintoprofiili = pgTable("tutkintoprofiili", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tutkintoId: text("tutkinto_id")
    .notNull()
    .references(() => tutkintokonfiguraatio.id, { onDelete: "cascade" }),
  // Pääkäyttäjän antama monikielinen profiilin nimi (LocalizedString).
  nimi: jsonb("nimi").$type<LocalizedString>().notNull(),
  // Profiilien keskinäinen järjestys tutkinnon sisällä (pääkäyttäjän asettama).
  // Pienempi = ylempänä. Uudet profiilit saavat suurimman arvon (loppuun).
  // Heijastuu sekä admin- että opiskelija-UI:hin.
  jarjestys: integer("jarjestys").notNull().default(0),
  luotuAt: timestamp("luotu_at", { withTimezone: true }).notNull().defaultNow(),
  paivitettyAt: timestamp("paivitetty_at", { withTimezone: true }).notNull().defaultNow(),
  paivittajaAimoUserId: uuid("paivittaja_aimo_user_id").references(() => aimoUsers.aimoUserId, {
    onDelete: "set null",
  }),
  poistettuAt: timestamp("poistettu_at", { withTimezone: true }),
  poistajaAimoUserId: uuid("poistaja_aimo_user_id").references(() => aimoUsers.aimoUserId, {
    onDelete: "set null",
  }),
});

/**
 * Profiilikohtainen osaamisala-valinta. Rivi luodaan kullekin
 * perusteen osaamisalalle; `kaytossa` ratkaisee tarjotaanko se opiskelijalle.
 */
export const tutkintoprofiiliOsaamisalat = pgTable(
  "tutkintoprofiili_osaamisalat",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    profiiliId: bigint("profiili_id", { mode: "number" })
      .notNull()
      .references(() => tutkintoprofiili.id, { onDelete: "cascade" }),
    koodiArvo: text("koodi_arvo").notNull(),
    nimiFi: text("nimi_fi"),
    kaytossa: boolean("kaytossa").notNull().default(true),
  },
  (table) => [unique("tutkintoprofiili_osaamisala_uniq").on(table.profiiliId, table.koodiArvo)],
);

/**
 * Profiilikohtainen tutkinnon osan valintatila. Pelkkä valinta +
 * näyttötiedot; varsinainen sisältö on jaetussa
 * `tutkintokonfiguraatio.tutkinto_data`-rakenteessa. `kaytossaOsaKoodit`
 * johdetaan riveistä joilla `kaytossa = true`.
 */
export const tutkintoprofiiliTutkinnonOsat = pgTable(
  "tutkintoprofiili_tutkinnon_osat",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    profiiliId: bigint("profiili_id", { mode: "number" })
      .notNull()
      .references(() => tutkintoprofiili.id, { onDelete: "cascade" }),
    koodiArvo: text("koodi_arvo").notNull(),
    nimiFi: text("nimi_fi"),
    pakollisuus: varchar("pakollisuus", { length: 32 }),
    osaamisalaKoodiarvo: text("osaamisala_koodiarvo"),
    kaytossa: boolean("kaytossa").notNull().default(true),
  },
  (table) => [unique("tutkintoprofiili_osa_uniq").on(table.profiiliId, table.koodiArvo)],
);

/**
 * Profiilikohtainen tutkintonimike-valinta. Rivi luodaan kullekin
 * perusteen (osaamisala, nimike) -parille; `kaytossa` ratkaisee tarjotaanko
 * nimike opiskelijalle. Komposiittiavain sallii saman `tutkintonimikeArvo`:n
 * useassa osaamisalassa erillisinä pareina. `osaamisalaKoodiarvo = ""`
 * (sentinel) tarkoittaa osaamisalatonta (litteää) nimikettä, jotta uniikkirajoite
 * toimii myös NULL-arvoilla.
 */
export const tutkintoprofiiliTutkintonimikkeet = pgTable(
  "tutkintoprofiili_tutkintonimikkeet",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    profiiliId: bigint("profiili_id", { mode: "number" })
      .notNull()
      .references(() => tutkintoprofiili.id, { onDelete: "cascade" }),
    tutkintonimikeArvo: text("tutkintonimike_arvo").notNull(),
    osaamisalaKoodiarvo: text("osaamisala_koodiarvo").notNull().default(""),
    nimiFi: text("nimi_fi"),
    kaytossa: boolean("kaytossa").notNull().default(true),
  },
  (table) => [
    unique("tutkintoprofiili_nimike_uniq").on(
      table.profiiliId,
      table.tutkintonimikeArvo,
      table.osaamisalaKoodiarvo,
    ),
  ],
);

/**
 * Raportointirajapinnan API-avaimet. Avain talletetaan vain
 * hash-muodossa (`hash`, SHA-256 + pepper); selväkielinen avain näytetään
 * pääkäyttäjälle vain luonnin yhteydessä. `etuliite` auttaa
 * tunnistamaan oikean rivin listauksessa ilman koko avainta. Kumoaminen on
 * pehmeä: `voimassa = false`, rivi säilyy historiaa varten.
 */
export const apiAvaimet = pgTable("api_avaimet", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  etuliite: text("etuliite").notNull(),
  hash: text("hash").notNull().unique(),
  kuvaus: text("kuvaus"),
  luonutAimoUserId: uuid("luonut_aimo_user_id").references(() => aimoUsers.aimoUserId, {
    onDelete: "set null",
  }),
  luotuAt: timestamp("luotu_at", { withTimezone: true }).notNull().defaultNow(),
  viimeisinKayttoAt: timestamp("viimeisin_kaytto_at", { withTimezone: true }),
  voimassa: boolean("voimassa").notNull().default(true),
  kumottuAt: timestamp("kumottu_at", { withTimezone: true }),
});

/**
 * Konfiguraatiomuutosten yhtenäinen loki: yksi rivi jokaisesta
 * pääkäyttäjän tekemästä konfiguraatiomuutoksesta muutoshistorianäkymää varten.
 * `tekija_aimo_user_id` on FK `ON DELETE SET NULL`; `tekija_entra_upn_kopio`
 * kopioidaan kirjoitushetkellä, jotta lokirivi pysyy luettavana käyttäjän
 * mahdollisen poiston jälkeenkin. `vanha_arvo`/`uusi_arvo` ovat vapaamuotoista
 * JSONB:tä (ei salaisuuksia eikä suuria HTML-blobeja).
 */
export const konfiguraatioMuutokset = pgTable(
  "konfiguraatio_muutokset",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    muutosaika: timestamp("muutosaika", { withTimezone: true }).notNull().defaultNow(),
    tekijaAimoUserId: uuid("tekija_aimo_user_id").references(() => aimoUsers.aimoUserId, {
      onDelete: "set null",
    }),
    tekijaEntraUpnKopio: text("tekija_entra_upn_kopio"),
    kohdealue: text("kohdealue").notNull(),
    tunniste: text("tunniste"),
    vanhaArvo: jsonb("vanha_arvo"),
    uusiArvo: jsonb("uusi_arvo"),
    kuvaus: text("kuvaus"),
  },
  (table) => [
    check(
      "konfiguraatio_muutokset_kohdealue_check",
      sql`${table.kohdealue} in ('tutkinnot', 'tutkinnon_osat', 'osaamisalat', 'asetukset', 'teema', 'saavutettavuusseloste', 'api_avaimet')`,
    ),
    index("konfiguraatio_muutokset_muutosaika_idx").on(table.muutosaika.desc()),
    index("konfiguraatio_muutokset_kohdealue_muutosaika_idx").on(
      table.kohdealue,
      table.muutosaika.desc(),
    ),
  ],
);
