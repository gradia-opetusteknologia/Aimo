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

import { z } from "zod";
import { Kenttametatiedot } from "./esitiedot";
import { Kieli, LocalizedString } from "./language";
import { Osaamisala } from "./tutkinnot";

export const LiittyyTutkintoon = z.enum(["liittyy", "saattaa_liittya", "ei_liity"]);
export type LiittyyTutkintoon = z.infer<typeof LiittyyTutkintoon>;
export const KoulutusTyyppi = z.enum([
  "ammatillinenKoulutus",
  "lukio",
  "ammattikorkeakoulu",
  "yliopisto",
  "muu",
]);
export type KoulutusTyyppi = z.infer<typeof KoulutusTyyppi>;
export const TutkinnonAste = z.enum([
  "perustutkinto",
  "ammattitutkinto",
  "erikoisammattitutkinto",
  "tutkinnon_osa",
]);
export type TutkinnonAste = z.infer<typeof TutkinnonAste>;
export const SuorituksenOsuus = z.enum(["alle_puolet", "noin_puolet", "yli_puolet"]);
export type SuorituksenOsuus = z.infer<typeof SuorituksenOsuus>;
// Kelvoton arvo raportoidaan `ctx.addIssue`:lla eikä heittämällä: `.transform`in
// sisältä heitetty poikkeus karkaisi `safeParse`n ohi kutsujalle asti, jolloin
// rajapinnat eivät saisi virheestä kenttäpolkua vaan geneerisen 500:n.
const Vuosi = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .transform((val, ctx) => {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    if (Number.isNaN(num) || !Number.isInteger(num)) {
      ctx.addIssue({ code: "custom", message: "year must be a valid integer" });
      return z.NEVER;
    }
    return num as number;
  });
const Kuukausi = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .transform((val, ctx) => {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    if (Number.isNaN(num) || !Number.isInteger(num) || num < 1 || num > 12) {
      ctx.addIssue({ code: "custom", message: "month must be an integer between 1 and 12" });
      return z.NEVER;
    }
    return num as number;
  });
/**
 * Esitietolomakkeen vapaatekstikentän enimmäispituus merkkeinä. Sama raja on
 * käyttöliittymän syötekentissä; palvelin hylkää pidemmät, koska profiili
 * kulkee sellaisenaan kielimallikehotteisiin ja raporttiin.
 */
export const MAX_ESITIETO_TEKSTIN_PITUUS = 1024;
const EsitietoTeksti = z.string().max(MAX_ESITIETO_TEKSTIN_PITUUS);
export const AmmatillinenKoulutus = z
  .object({
    tyyppi: z.literal("ammatillinenKoulutus"),
    tutkintoTaiPaaine: EsitietoTeksti,
    ammattiTutkinnonAste: TutkinnonAste,
    valmistui: z.boolean(),
    valmistumisvuosi: Vuosi,
    aloittamisvuosi: Vuosi,
    lopettamisvuosi: Vuosi,
    suorituksenOsuus: SuorituksenOsuus.nullable().optional(),
    liittyyTutkintoon: LiittyyTutkintoon.optional().default("ei_liity"),
    /**
     * Opiskelijan valitsema osaamisala kun tutkinto sisältää osaamisaloja,
     * tai Oma opintopolku -datasta tunnistettu osaamisala. Kenttä on
     * **valinnainen**, jolloin sama skeema kattaa kolme tilaa:
     *
     * 1. **Tutkinto ilman osaamisaloja** (esim. liiketoiminnan
     *    perustutkinto OPH-4394-2023, jossa `osaamisalat: []`). Kenttä
     *    jätetään asettamatta.
     * 2. **Tutkinto osaamisaloilla, mutta opiskelija valinnut "Ei vielä
     *    valittu"**. Kenttä jätetään asettamatta.
     * 3. **Opiskelija valinnut tietyn osaamisalan** tai Koski-tunnistus
     *    täyttänyt esivalinnan. Kenttä sisältää `Osaamisala`-
     *    rakenteen, jonka `koodiarvo` on Opetushallituksen
     *    Koodistopalvelun `osaamisala`-koodiston koodiarvo (esim. `"1797"`)
     *    ja `nimi` `LocalizedString`-muodossa.
     *
     * Tiloja 1 ja 2 ei tällä tasolla eroteta — erotus tehdään ePerusteet-
     * perusteen `osaamisalat`-listan tyhjyydestä (case 1) tai siitä, että
     * käyttäjä on käyttöliittymässä eksplisiittisesti valinnut "Ei vielä
     * valittu" (case 2).
     */
    osaamisala: Osaamisala.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.valmistui) {
      if (data.valmistumisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["valmistumisvuosi"],
          message: "valmistumisvuosi is required when valmistui is true",
        });
      }
    } else {
      if (!data.suorituksenOsuus) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["suorituksenOsuus"],
          message: "suorituksenOsuus is required when valmistui is false",
        });
      }
      if (data.aloittamisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["aloittamisvuosi"],
          message: "aloittamisvuosi is required when valmistui is false",
        });
      }
    }
  });
export type AmmatillinenKoulutus = z.infer<typeof AmmatillinenKoulutus>;
export const LukioKoulutus = z
  .object({
    tyyppi: z.literal("lukio"),
    tutkintoTaiPaaine: EsitietoTeksti,
    valmistui: z.boolean(),
    valmistumisvuosi: Vuosi,
    aloittamisvuosi: Vuosi,
    lopettamisvuosi: Vuosi,
    suorituksenOsuus: SuorituksenOsuus.nullable().optional(),
    liittyyTutkintoon: LiittyyTutkintoon.optional().default("ei_liity"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.valmistui) {
      if (data.valmistumisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["valmistumisvuosi"],
          message: "valmistumisvuosi is required when valmistui is true",
        });
      }
    } else {
      if (!data.suorituksenOsuus) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["suorituksenOsuus"],
          message: "suorituksenOsuus is required when valmistui is false",
        });
      }
      if (data.aloittamisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["aloittamisvuosi"],
          message: "aloittamisvuosi is required when valmistui is false",
        });
      }
    }
  });
export type LukioKoulutus = z.infer<typeof LukioKoulutus>;
export const OpintojenTavoite = z.enum(["tutkinto", "kurssit"]);
export type OpintojenTavoite = z.infer<typeof OpintojenTavoite>;
export const AmmattikorkeakouluKoulutus = z
  .object({
    tyyppi: z.literal("ammattikorkeakoulu"),
    tutkintoTaiPaaine: EsitietoTeksti,
    opintojenTavoite: OpintojenTavoite.optional().default("tutkinto"),
    valmistui: z.boolean(),
    valmistumisvuosi: Vuosi,
    aloittamisvuosi: Vuosi,
    lopettamisvuosi: Vuosi,
    suorituksenOsuus: SuorituksenOsuus.nullable().optional(),
    liittyyTutkintoon: LiittyyTutkintoon.optional().default("ei_liity"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.opintojenTavoite === "kurssit") {
      if (data.aloittamisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["aloittamisvuosi"],
          message: "aloittamisvuosi is required for kurssit",
        });
      }
      if (data.lopettamisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["lopettamisvuosi"],
          message: "lopettamisvuosi is required for kurssit",
        });
      }
      return;
    }
    if (data.valmistui) {
      if (data.valmistumisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["valmistumisvuosi"],
          message: "valmistumisvuosi is required when valmistui is true",
        });
      }
    } else {
      if (!data.suorituksenOsuus) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["suorituksenOsuus"],
          message: "suorituksenOsuus is required when valmistui is false",
        });
      }
      if (data.aloittamisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["aloittamisvuosi"],
          message: "aloittamisvuosi is required when valmistui is false",
        });
      }
    }
  });
export type AmmattikorkeakouluKoulutus = z.infer<typeof AmmattikorkeakouluKoulutus>;
export const YliopistoKoulutus = z
  .object({
    tyyppi: z.literal("yliopisto"),
    tutkintoTaiPaaine: EsitietoTeksti,
    opintojenTavoite: OpintojenTavoite.optional().default("tutkinto"),
    valmistui: z.boolean(),
    valmistumisvuosi: Vuosi,
    aloittamisvuosi: Vuosi,
    lopettamisvuosi: Vuosi,
    suorituksenOsuus: SuorituksenOsuus.nullable().optional(),
    liittyyTutkintoon: LiittyyTutkintoon.optional().default("ei_liity"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.opintojenTavoite === "kurssit") {
      if (data.aloittamisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["aloittamisvuosi"],
          message: "aloittamisvuosi is required for kurssit",
        });
      }
      if (data.lopettamisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["lopettamisvuosi"],
          message: "lopettamisvuosi is required for kurssit",
        });
      }
      return;
    }
    if (data.valmistui) {
      if (data.valmistumisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["valmistumisvuosi"],
          message: "valmistumisvuosi is required when valmistui is true",
        });
      }
    } else {
      if (!data.suorituksenOsuus) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["suorituksenOsuus"],
          message: "suorituksenOsuus is required when valmistui is false",
        });
      }
      if (data.aloittamisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["aloittamisvuosi"],
          message: "aloittamisvuosi is required when valmistui is false",
        });
      }
    }
  });
export type YliopistoKoulutus = z.infer<typeof YliopistoKoulutus>;
export const MuuKoulutus = z
  .object({
    tyyppi: z.literal("muu"),
    kuvaus: EsitietoTeksti,
    liittyyTutkintoon: LiittyyTutkintoon.optional().default("ei_liity"),
  })
  .strict();
export type MuuKoulutus = z.infer<typeof MuuKoulutus>;
export const OpinnotPerusKouluStatus = z.enum([
  "valmistunut",
  "osittain_tai_epavarma",
  "ei_kaynyt",
]);
export type OpinnotPerusKouluStatus = z.infer<typeof OpinnotPerusKouluStatus>;
export const OpinnotPerusKoulu = z
  .object({
    status: OpinnotPerusKouluStatus.optional(),
    valmistumisvuosi: Vuosi,
    suoritettuSuomessa: z.boolean().nullable().optional(),
    liittyyTutkintoon: LiittyyTutkintoon.optional().default("ei_liity"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === "valmistunut") {
      if (data.valmistumisvuosi == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["valmistumisvuosi"],
          message: "valmistumisvuosi is required when status is 'valmistunut'",
        });
      }
    }
  });
export type OpinnotPerusKoulu = z.infer<typeof OpinnotPerusKoulu>;
export const LuvatJaKortit = z.enum([
  "anniskelupassi",
  "ensiaputodistus_ea1",
  "ensiaputodistus_ea2",
  "hygieniapassi",
  "ikarajapassi",
  "jarjestyksenvalvojakortti",
  "tulityokortti",
  "tyoturvallisuuskortti",
  "muu",
]);
export type LuvatJaKortit = z.infer<typeof LuvatJaKortit>;
export const LuvatJaKortitItem = z
  .object({
    id: LuvatJaKortit,
    kuvaus: EsitietoTeksti.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.id === "muu") {
      const has = typeof data.kuvaus === "string" && data.kuvaus.trim() !== "";
      if (!has) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["kuvaus"],
          message: "kuvaus is required when id is 'muu'",
        });
      }
    }
  });
export type LuvatJaKortitItem = z.infer<typeof LuvatJaKortitItem>;
export const OpiskelijaLuvatJaKortit = z
  .object({
    items: z.array(LuvatJaKortitItem).default([]),
  })
  .strict();
export type OpiskelijaLuvatJaKortit = z.infer<typeof OpiskelijaLuvatJaKortit>;
export const UlkomaanOpintoTyyppi = z.enum([
  "lukioVastaava",
  "ammatillinenVastaava",
  "ammattikorkeaVastaava",
  "yliopistoVastaava",
  "muu",
]);
export type UlkomaanOpintoTyyppi = z.infer<typeof UlkomaanOpintoTyyppi>;
export const UlkomaanOpinto = z
  .object({
    tyyppi: UlkomaanOpintoTyyppi,
    kuvaus: EsitietoTeksti,
  })
  .strict();
export type UlkomaanOpinto = z.infer<typeof UlkomaanOpinto>;
export const OpinnotUlkomailla = z
  .object({
    suorittanut: z.boolean().optional(),
    opinnot: z.array(UlkomaanOpinto).default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.suorittanut) {
      const hasStructured = Array.isArray(data.opinnot) && data.opinnot.length > 0;
      if (!hasStructured) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["opinnot"],
          message:
            "Ulkomailla suoritettuja opintoja pitää olla vähintään yksi, kun suorittanut on true",
        });
      }
    }
  });
export type OpinnotUlkomailla = z.infer<typeof OpinnotUlkomailla>;
export const OpiskelijaKoulutus = z.union([
  AmmatillinenKoulutus,
  LukioKoulutus,
  AmmattikorkeakouluKoulutus,
  YliopistoKoulutus,
  MuuKoulutus,
]);
export type OpiskelijaKoulutus = z.infer<typeof OpiskelijaKoulutus>;
export const Tyoaikamuoto = z.enum(["kokoaikainen", "osa_aikainen"]);
export type Tyoaikamuoto = z.infer<typeof Tyoaikamuoto>;
export const OpiskelijaTyokokemus = z
  .object({
    tehtava: EsitietoTeksti,
    tyonantaja: EsitietoTeksti,
    alkuKuukausi: Kuukausi,
    alkuVuosi: Vuosi,
    loppuKuukausi: Kuukausi,
    loppuVuosi: Vuosi,
    isPatkaTyo: z.boolean().optional().default(false),
    tyoaikamuoto: Tyoaikamuoto.optional(),
    kokonaiskestoKk: z.number().int().positive().optional(),
    liittyyTutkintoon: LiittyyTutkintoon.optional().default("ei_liity"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.alkuKuukausi == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alkuKuukausi"],
        message: "alkuKuukausi is required",
      });
    }
    if (data.alkuVuosi == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alkuVuosi"],
        message: "alkuVuosi is required",
      });
    }
    const hasEndMonth = data.loppuKuukausi != null;
    const hasEndYear = data.loppuVuosi != null;
    if (hasEndYear && !hasEndMonth) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["loppuKuukausi"],
        message: "loppuKuukausi is required when loppuVuosi is provided",
      });
    }
    if (!data.isPatkaTyo && data.tyoaikamuoto == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tyoaikamuoto"],
        message: "tyoaikamuoto is required when isPatkaTyo is false",
      });
    }
    if (data.isPatkaTyo && data.kokonaiskestoKk == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["kokonaiskestoKk"],
        message: "kokonaiskestoKk is required when isPatkaTyo is true",
      });
    }
  });
export type OpiskelijaTyokokemus = z.infer<typeof OpiskelijaTyokokemus>;
export const OpiskelijaOpinnot = z
  .object({
    perusKoulu: OpinnotPerusKoulu,
    koulutukset: z.array(OpiskelijaKoulutus),
  })
  .strict();
export type OpiskelijaOpinnot = z.infer<typeof OpiskelijaOpinnot>;

// --- YTO-sääntömoottorin lähdedata (OPH-3887-2026 liitteet 1–4) -----------

/** Laajuuden yksikkö YTO-lähdesuorituksessa (Koski `opintojenlaajuusyksikko`). */
export const YtoLaajuusYksikko = z.enum(["op", "osp", "kurssi", "muu"]);
export type YtoLaajuusYksikko = z.infer<typeof YtoLaajuusYksikko>;

/**
 * Yhden Koski-osasuorituksen kentät YTO-sääntömoottoria varten. Sama
 * kenttäjoukko kelpaa sekä ylätasolle (lukion oppiaine / ammatillisen
 * tutkinnon osa) että alatasolle (lukion moduuli / YTO:n osa-alue).
 */
const ytoSuoritusKentat = {
  /** Koodiarvo, esim. `AI`, `ÄI1`, `MAY1`, `YH1`, `VVAI22`, `MLFK`. */
  koodi: z.string().nullable().optional(),
  /** Koodiston URI, esim. `moduulikoodistolops2021`, `ammatillisenoppiaineet`. */
  koodisto: z.string().nullable().optional(),
  nimi: z.string().nullable().optional(),
  laajuus: z.number().nullable().optional(),
  laajuusYksikko: YtoLaajuusYksikko.optional(),
  /** Koskin `koulutusmoduuli.pakollinen`. Ks. `lukio.ts`: ei luotettava YTO-osa-alueilla. */
  pakollinen: z.boolean().nullable().optional(),
  /** Arvosanan koodiarvo, esim. `8` tai `S`. Tarvitaan mm. OP2:n numeerisuuteen. */
  arvosana: z.string().nullable().optional(),
  hyvaksytty: z.boolean().nullable().optional(),
  /** Kielivalikoiman koodiarvo (`SV`, `EN`, `FI`, ...) kieliaineilla. */
  kieli: z.string().nullable().optional(),
  /** Matematiikan oppimäärä: `MAA` (pitkä) tai `MAB` (lyhyt). */
  oppimaara: z.string().nullable().optional(),
} as const;

export const YtoSuoritusRivi = z.object({ ...ytoSuoritusKentat }).strict();
export type YtoSuoritusRivi = z.infer<typeof YtoSuoritusRivi>;

/** Ylätason suoritus alasuorituksineen (oppiaine → moduulit, tutkinnon osa → osa-alueet). */
export const YtoSuoritusRyhma = z
  .object({ ...ytoSuoritusKentat, osat: z.array(YtoSuoritusRivi).optional() })
  .strict();
export type YtoSuoritusRyhma = z.infer<typeof YtoSuoritusRyhma>;

export const YtoLahdeTyyppi = z.enum(["lukio", "ammatillinen_pt"]);
export type YtoLahdeTyyppi = z.infer<typeof YtoLahdeTyyppi>;

/**
 * Yksi YTO-tunnistuksen lähdeopiskeluoikeus (lukio tai aiempi ammatillinen
 * perustutkinto) Oma opintopolku -tuonnista.
 *
 * Kenttä asuu **profiilin juuressa** eikä `opinnot.koulutukset[]`-rivillä,
 * vaikka data koskee samoja opintoja. Syyt:
 *
 * 1. Esitietolomakkeen lukio-/ammattinäkymät rakentavat koulutusrivit uudelleen
 *    lomakkeen kentistä, jolloin rivikohtaiset lisäkentät katoaisivat.
 * 2. Profiili serialisoidaan sellaisenaan LLM-kehotteisiin (mm. raportin
 *    yksikköarviot, jotka ajetaan kymmeniä kertoja). Täysi lukion suoritusluettelo
 *    on satoja rivejä, joten se karsitaan kehotteista `ilmanYtoLahteita`:lla.
 * 3. `RaporttiAiempiOsaaminen` poimii vain `opinnot`-haaran, joten juuritason
 *    kenttä ei myöskään vuoda tallennettuun raportti-JSONiin.
 *
 * Asetetaan **vain** Koski-parserissa (`koskiParser.ts`), joten kentän olemassaolo
 * on samalla todiste siitä, että YTO-arviointi perustuu varmennettuun
 * Opintopolku-dataan (FR: "YTO-osuus vain Opintopolku-linkillä").
 */
export const YtoLahde = z
  .object({
    tyyppi: YtoLahdeTyyppi,
    nimi: z.string().nullable().optional(),
    /** Lähdeperusteen diaarinumero, esim. `OPH-2263-2019` tai `47/011/2014`. */
    diaarinumero: z.string().nullable().optional(),
    koulutuskoodi: z.string().nullable().optional(),
    valmistui: z.boolean(),
    valmistumisvuosi: Vuosi,
    aloittamisvuosi: Vuosi,
    suoritukset: z.array(YtoSuoritusRyhma),
  })
  .strict();
export type YtoLahde = z.infer<typeof YtoLahde>;

export const OpiskelijaProfiili = z
  .object({
    opinnot: OpiskelijaOpinnot,
    opinnotUlkomailla: OpinnotUlkomailla,
    luvatJaKortit: OpiskelijaLuvatJaKortit,
    tyokokemus: z.array(OpiskelijaTyokokemus),
    /**
     * Per-kenttä alkuperämetatieto. Asetetaan Oma
     * opintopolku -tuonnissa esitäytetyille kentille; käsin täytetyille
     * kentille jätetään asettamatta (tulkitaan `lahde = "kayttaja"`).
     */
    kenttametatiedot: Kenttametatiedot.optional(),
    /** YTO-sääntömoottorin lähdedata Oma opintopolku -tuonnista (ks. {@link YtoLahde}). */
    ytoLahteet: z.array(YtoLahde).optional(),
    /**
     * Oma opintopolku -tuonnin ajankohta ISO-aikaleimana. Asetetaan vain
     * `koskiParser`issa tuontihetkellä.
     *
     * Kenttä on olemassa esitietojen muistamista varten: kun aiemman kyselyn
     * tiedot esitäytetään uuteen kyselyyn, Opintopolku-data voi olla kuukausia
     * vanhaa. Aimo ei hae sitä automaattisesti uudelleen eikä mitätöi sitä,
     * vaan näyttää hakupäivän ja jättää ajantasaisuuden opiskelijan vastuulle.
     *
     * Valinnainen, jotta ennen kentän käyttöönottoa tallennetut profiilit
     * läpäisevät edelleen `.strict()`-validoinnin.
     */
    opintopolkuHaettuAt: z.string().datetime().optional(),
    /**
     * Opiskelijan vastaus kysymykseen "Onko sinulla työkokemusta?".
     *
     * Vastausta ei voi päätellä `tyokokemus`-taulukosta: tyhjä taulukko
     * tarkoittaa yhtä hyvin "ei työkokemusta" kuin "ei vielä vastattu".
     * Ilman omaa kenttää "Ei"-vastaus katoaisi tallennuksessa, ja luonnoksesta
     * jatkava tai esitiedoillaan esitäytetty opiskelija joutuisi vastaamaan
     * uudelleen.
     *
     * Valinnainen, jotta ennen kentän käyttöönottoa tallennetut profiilit
     * läpäisevät edelleen `.strict()`-validoinnin.
     */
    onTyokokemusta: z.boolean().optional(),
  })
  .strict();
export type OpiskelijaProfiili = z.infer<typeof OpiskelijaProfiili>;
export type OpiskelijaProfiiliInput = z.input<typeof OpiskelijaProfiili>;

/**
 * Profiilin karsittu kopio LLM-kehotteita varten: `ytoLahteet` on kone-
 * luettavaa sääntödataa (satoja moduulirivejä), josta ei ole hyötyä LLM:lle ja
 * joka kasvattaisi jokaisen kehotteen kokoa merkittävästi. Käytä tätä aina, kun
 * profiili serialisoidaan kehotteeseen tai lähetetään LLM:n muokattavaksi.
 */
export function ilmanYtoLahteita<T>(profiili: T): T {
  if (!profiili || typeof profiili !== "object") return profiili;
  const { ytoLahteet: _ytoLahteet, ...rest } = profiili as Record<string, unknown>;
  return rest as T;
}
export const ViestinRooli = z.enum(["user", "assistant", "system"]);
export type ViestinRooli = z.infer<typeof ViestinRooli>;
export const ViestinTila = z.enum(["jatka", "uusi_aihe", "loppu", "virhe", "vastaus", "lisatieto"]);
export type ViestinTila = z.infer<typeof ViestinTila>;
export const Viesti = z
  .object({
    id: z.string(),
    date: z.string().datetime(),
    role: ViestinRooli,
    aihe: z.string(),
    viesti: z.string(),
    status: ViestinTila.optional(),
  })
  .strict();
export type Viesti = z.infer<typeof Viesti>;
export const KeskustelunTila = ViestinTila;
export type KeskustelunTila = z.infer<typeof KeskustelunTila>;
export const KeskusteluMerkinta = z
  .object({
    id: z.string(),
    date: z.string().datetime(),
    role: ViestinRooli,
    aihe: z.string(),
    viesti: z.string(),
    status: KeskustelunTila,
  })
  .strict();
export type KeskusteluMerkinta = z.infer<typeof KeskusteluMerkinta>;
export const VastauksenIntentio = z.enum([
  "ohita_kysymys",
  "seuraava_aihe",
  "kysymykseen_vastattu",
  "tarvitaan_jatkokysymys",
  "kayttajan_viesti_hylatty",
  "lopeta_haastattelu",
  "kayttajan_kysymys_botille",
]);
export type VastauksenIntentio = z.infer<typeof VastauksenIntentio>;
export const SeuraavaToiminto = z.enum([
  "esita_jatkokysymys",
  "esita_uusi",
  "seuraava_aihe",
  "ei_toimintoa",
]);
export type SeuraavaToiminto = z.infer<typeof SeuraavaToiminto>;
export const VastauksenAnalyysi = z
  .object({
    // Diagnostiset kentät (LLM:n sisäinen päättely). Valinnaisia, koska UIApp
    // poistaa ne palvelimella kun apuväline `HELPER_SHOW_ANSWER_ANALYSIS` on
    // pois päältä, jottei sisäistä päättelyä välitetä selaimeen.
    intentio: VastauksenIntentio.optional(),
    analyysi: z.string().optional(),
    aihe: z.string().optional(),
    // Käyttöliittymän ohjauslogiikka tarvitsee tämän lipun tilasta riippumatta.
    seuraavaToiminto: SeuraavaToiminto.optional(),
  })
  .strict();
export type VastauksenAnalyysi = z.infer<typeof VastauksenAnalyysi>;
export const AloitaHaastatteluRequest = z
  .object({
    thread_id: z.string().optional(),
    kieli: Kieli,
    /**
     * Valitun profiilin surrogaattitunniste (numeerinen merkkijonona).
     * Ratkaisee käytettävän tutkintokonfiguraation (peruste + TOTSU + karsinta).
     */
    profiili_id: z.string(),
    /**
     * Opiskelijan valitseman osaamisalan koodiarvo (`osaamisala`-koodisto,
     * esim. `"1797"`).
     *
     * - **Asetettu**: opiskelija valitsi tietyn osaamisalan. LangGraph-noodit
     *   (suunnitelma, kysymyksenmuodostus, raportti) rajaavat ja
     *   personoivat sisällön valitun osaamisalan mukaan.
     * - **`undefined`**: tutkinnolla ei ole osaamisaloja TAI opiskelija
     *   valitsi "Ei vielä valittu". LangGraph käyttää vain
     *   yhteisiä pakollisia osia eikä lisää osaamisalakontekstia.
     */
    osaamisala_koodi: z.string().optional(),
    /**
     * Opiskelijan valitseman tutkintonimikkeen koodiarvo
     * (`tutkintonimikkeet`-koodisto). Valinnainen: asetetaan vain kun tutkinnolla
     * on tarjolla tutkintonimikkeitä ja opiskelija on valinnut jonkin niistä.
     * Sisältösuodatus tehdään edelleen `osaamisala_koodi`-kentän kautta (nimike
     * vain ajaa osaamisalavalinnan); nimike kulkee raporttiin näytettäväksi.
     */
    tutkintonimike_koodi: z.string().optional(),
    opiskelijaProfiili: OpiskelijaProfiili,
  })
  .strict();
export type AloitaHaastatteluRequest = z.infer<typeof AloitaHaastatteluRequest>;
export const AloitaHaastatteluResponse = z
  .object({
    thread_id: z.string(),
    luotu: z.boolean(),
    aiheet: z.array(
      z.object({
        nimi: z.string(),
      }),
    ),
  })
  .strict();
export type AloitaHaastatteluResponse = z.infer<typeof AloitaHaastatteluResponse>;
/**
 * Opiskelijan haastatteluviestin enimmäispituus merkkeinä. Sama raja on
 * käyttöliittymän syötekentässä; palvelin hylkää pidemmät viestit, jottei
 * kielimallille voi lähettää rajattoman pitkää syötettä ohi käyttöliittymän.
 */
export const MAX_VIESTI_PITUUS = 4096;

export const VastaaKysymykseenRequest = z
  .object({
    thread_id: z.string().optional(),
    viesti: z.union([
      z.string().max(MAX_VIESTI_PITUUS),
      z.object({
        viesti: z.string().max(MAX_VIESTI_PITUUS),
      }),
    ]),
  })
  .strict();
export type VastaaKysymykseenRequest = z.infer<typeof VastaaKysymykseenRequest>;
export const VastaaKysymykseenResponse = z
  .object({
    viestit: z.array(Viesti),
    vastauksenAnalyysi: VastauksenAnalyysi.optional(),
  })
  .strict();
export type VastaaKysymykseenResponse = z.infer<typeof VastaaKysymykseenResponse>;
export const RaporttiRequest = z
  .object({
    thread_id: z.string().optional(),
  })
  .strict();
export type RaporttiRequest = z.infer<typeof RaporttiRequest>;
export const OsaamisTaso = z.enum(["osaamista", "jonkin_verran_osaamista", "ei_tunnistettu"]);
export type OsaamisTaso = z.infer<typeof OsaamisTaso>;
export const RaporttiTutkinto = z
  .object({
    id: z.string(),
    nimi: LocalizedString,
    laajuus: z.number(),
    laajuusYksikko: z.string(),
    tutkintoNimike: LocalizedString,
    /**
     * Opiskelijan valitseman osaamisalan lokalisoitu nimi, kun
     * tutkinnolla on osaamisaloja ja opiskelija on valinnut jonkin niistä.
     * Puuttuu, jos tutkinnolla ei ole osaamisaloja tai osaamisalaa ei ole
     * valittu ("Ei vielä valittu"). Jälkimmäisessä tapauksessa
     * {@link RaporttiTutkinto.osaamisalaEiValittu} on `true`.
     * Vanhat tallennetut raportit eivät sisällä kenttää.
     */
    osaamisala: LocalizedString.optional(),
    /**
     * `true` kun tutkinnolla **on** osaamisaloja mutta opiskelija valitsi
     * "Ei vielä valittu". Raportti merkitsee tällöin valinnan puuttumisen ja
     * kertoo, että näkyvissä ovat kaikkien osaamisalojen pakolliset tutkinnon
     * osat. Erillinen lippu tarvitaan, koska pelkkä puuttuva `osaamisala` ei
     * erota tätä osaamisalattomasta tutkinnosta — kannassa ja agentin tilassa
     * molemmat ovat `null`.
     * Puuttuu vanhoista tallennetuista raporteista.
     */
    osaamisalaEiValittu: z.boolean().optional(),
    /**
     * Opiskelijan valitseman tutkintonimikkeen lokalisoitu nimi, kun
     * tutkinnolla on tarjolla tutkintonimikkeitä ja opiskelija on valinnut
     * jonkin niistä. Puuttuu muutoin (ja vanhoista tallennetuista raporteista).
     */
    valittuTutkintonimike: LocalizedString.optional(),
  })
  .strict();
export type RaporttiTutkinto = z.infer<typeof RaporttiTutkinto>;
export const VapaaAjanOsaaminen = z
  .object({
    nimi: LocalizedString,
    vuodet: z.number().int().nullable().optional(),
    lisatiedot: z.array(LocalizedString).optional(),
  })
  .strict();
export type VapaaAjanOsaaminen = z.infer<typeof VapaaAjanOsaaminen>;
export const RaporttiAiempiOsaaminen = z
  .object({
    opinnot: OpiskelijaOpinnot,
    opinnotUlkomailla: OpinnotUlkomailla,
    luvatJaKortit: OpiskelijaLuvatJaKortit,
    tyokokemus: z.array(OpiskelijaTyokokemus),
    vapaaAikaJaHarrastukset: z.array(VapaaAjanOsaaminen),
    /**
     * Per-kenttä alkuperämetatieto. Kuljetetaan profiilista raportin
     * koostamiseen, jotta Oma opintopolku -lähteiset rivit voidaan merkitä
     * *"Lähde: Oma opintopolku"*.
     */
    kenttametatiedot: Kenttametatiedot.optional(),
  })
  .strict();
export type RaporttiAiempiOsaaminen = z.infer<typeof RaporttiAiempiOsaaminen>;
/**
 * Tutkinnon osan LLM-analyysi kategorioittain eriteltynä. Jokainen kategoria on
 * `LocalizedString`, jossa on vain perustelun teksti (ilman "Kategoria:"-etuliitettä) —
 * kategorian otsikko tulee käännöksistä (i18n) renderöintihetkellä. Kategoria jätetään
 * pois, jos kyseiselle osa-alueelle ei löydy perusteltua yhteyttä tutkinnon osaan.
 */
export const RaporttiUnitAnalyysi = z
  .object({
    tyokokemus: LocalizedString.optional(),
    opinnot: LocalizedString.optional(),
    harrastukset: LocalizedString.optional(),
  })
  .strict();
export type RaporttiUnitAnalyysi = z.infer<typeof RaporttiUnitAnalyysi>;
/**
 * Yhteisen tutkinnon osan osa-alue raportilla (esim. "Viestintä ja vuorovaikutus
 * äidinkielellä, 4 osp"). Osa-alueet arvioidaan sääntöpohjaisesti
 * OPH-3887-2026:n liitteistä, joten ne eivät ole `unit`-solmuja: ne eivät saa
 * omaa LLM-analyysiä eivätkä kasvata raportin tutkinnon osien lukumääriä.
 */
export const RaporttiOsaAlue = z
  .object({
    /** Sääntötaulukon tunniste, esim. `VV_AI`. Vakaa avain testeille ja lokitukselle. */
    id: z.string(),
    nimi: LocalizedString,
    /** Osa-alueen laajuus kohdetutkinnossa (osp). */
    laajuus: z.number().nullable().optional(),
    taso: OsaamisTaso,
    /**
     * OPH-liitteiden "Osaamisen vastaavuus puuttuu …" -merkintä: osaaminen
     * vastaa muuten kohdetutkinnon tavoitteita, mutta osa tavoitteista jää
     * täydennettäväksi. Raportilla tähti kahden pallon perässä.
     */
    taydennysMerkinta: z.boolean().optional(),
    /** Lyhyt sääntöperustelu (esim. "Lukio-opinnot, OPH-2263-2019: 12/8 op"). */
    peruste: LocalizedString.optional(),
  })
  .strict();
export type RaporttiOsaAlue = z.infer<typeof RaporttiOsaAlue>;
export type RaporttiOsaaminenKohtaUnitType = {
  type: "unit";
  nimi: LocalizedString;
  tutkinnonOsaId?: number | null;
  laajuus?: number | null;
  taso: OsaamisTaso;
  analyysi?: RaporttiUnitAnalyysi;
  /** Yhteisten tutkinnon osien sääntöpohjainen osa-aluejaottelu (FR: YTO-raportti). */
  osaAlueet?: RaporttiOsaAlue[];
  /** true, kun vähintään yksi osa-alue on merkitty täydennettäväksi (tähti). */
  taydennysMerkinta?: boolean;
};
export type RaporttiOsaaminenKohtaGroupType = {
  type: "group";
  nimi: LocalizedString | null;
  laajuusMin?: number | null;
  laajuusMax?: number | null;
  kuvaus?: string;
  osat?: RaporttiOsaaminenKohtaType[];
  /**
   * Yhteisten tutkinnon osien ryhmä, jonka yhtäkään osaa ei tunnistettu.
   * Raportti näyttää ryhmän kohdalla huomautuksen, että YTO-osaamista
   * tunnistetaan vain Oma Opintopolku -palvelusta tuoduista tiedoista.
   */
  ytoTunnistamatta?: boolean;
};
export type RaporttiOsaaminenKohtaType =
  | RaporttiOsaaminenKohtaUnitType
  | RaporttiOsaaminenKohtaGroupType;
export const RaporttiOsaaminenKohta: z.ZodType<RaporttiOsaaminenKohtaType> = z.lazy(() =>
  z.union([
    z
      .object({
        type: z.literal("unit"),
        nimi: LocalizedString,
        tutkinnonOsaId: z.number().nullable().optional(),
        laajuus: z.number().nullable().optional(),
        taso: OsaamisTaso,
        analyysi: RaporttiUnitAnalyysi.optional(),
        osaAlueet: z.array(RaporttiOsaAlue).optional(),
        taydennysMerkinta: z.boolean().optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("group"),
        nimi: LocalizedString.nullable(),
        laajuusMin: z.number().nullable().optional(),
        laajuusMax: z.number().nullable().optional(),
        kuvaus: z.string().optional(),
        osat: z.array(RaporttiOsaaminenKohta).optional(),
        ytoTunnistamatta: z.boolean().optional(),
      })
      .strict(),
  ]),
);
export type RaporttiOsaaminenKohta = z.infer<typeof RaporttiOsaaminenKohta>;
/**
 * Yhteisten tutkinnon osien sääntöpohjaisen arvioinnin metatieto raportille:
 * mistä lähteistä tunnistus tehtiin ja mitä OPH-vastaavuusmatriisia sovellettiin.
 * Näytetään raportilla, jotta lukija näkee perusteen (diaarinumero) vuosiluvun
 * lisäksi ja tähtimerkinnän selityksen.
 */
export const RaporttiYtoTiedot = z
  .object({
    /** Sovelletut OPH-3887-2026:n liitteet, esim. `["liite1", "liite3"]`. */
    matriisit: z.array(z.string()).optional(),
    /** Kohdetutkinnon YTO-rakenteen kausi: `2026` = 1.8.2026 alkaen. */
    kohdeKausi: z.enum(["2026", "2018"]).optional(),
    lahteet: z
      .array(
        z
          .object({
            tyyppi: YtoLahdeTyyppi,
            nimi: z.string().optional(),
            diaarinumero: z.string().optional(),
            vuosi: z.number().int().nullable().optional(),
            valmistui: z.boolean().optional(),
          })
          .strict(),
      )
      .optional(),
    /** true, kun raportilla on vähintään yksi tähdellä merkitty osa-alue. */
    taydennysMerkintoja: z.boolean().optional(),
  })
  .strict();
export type RaporttiYtoTiedot = z.infer<typeof RaporttiYtoTiedot>;
export const RaporttiData = z
  .object({
    yhteenveto: LocalizedString,
    aiempiOsaaminen: RaporttiAiempiOsaaminen,
    osaaminenSuhteessaTutkintoon: z.object({
      tasot: z
        .object({
          osaamista: z.array(z.string()).optional(),
          jonkin_verran_osaamista: z.array(z.string()).optional(),
          ei_tunnistettu: z.array(z.string()).optional(),
        })
        .optional(),
      lukumaarat: z
        .object({
          osaamista: z.number().int(),
          jonkin_verran_osaamista: z.number().int(),
          ei_tunnistettu: z.number().int(),
        })
        .optional(),
      rakenne: RaporttiOsaaminenKohta.optional(),
      /** Yhteisten tutkinnon osien sääntöarvioinnin metatieto (ks. {@link RaporttiYtoTiedot}). */
      yto: RaporttiYtoTiedot.optional(),
    }),
  })
  .strict();
export type RaporttiData = z.infer<typeof RaporttiData>;
export const RaporttiResponse = z
  .object({
    tutkinto: RaporttiTutkinto,
    raportti: z.union([z.string(), RaporttiData]).nullable(),
    /**
     * Haastattelun (ja siten raportin LLM-osien) alkuperäinen kieli. Käytetään
     * ensisijaisena fallback-kielenä (ennen suomea), kun PDF generoidaan
     * toiselle kielelle eikä ePerusteet tarjoa käännöstä kentälle, sekä
     * raportin web-näkymässä silloin, kun `LocalizedString`-arvoa ei ole
     * käyttöliittymän nykyisellä kielellä.
     */
    alkuperainenKieli: Kieli,
  })
  .strict();
export type RaporttiResponse = z.infer<typeof RaporttiResponse>;
export const HaastatteluHistoriaResponse = z.array(Viesti);
export type HaastatteluHistoriaResponse = z.infer<typeof HaastatteluHistoriaResponse>;

/**
 * Keskeneräisen haastattelun jatkamisen tila (resume). Palautetaan
 * `GET /api/internal/haastatteluHistoria` -reitiltä, jotta käyttöliittymä voi
 * palauttaa koko aiemman keskustelun ja jatkaa samasta LangGraph-säikeestä:
 *  - `historia`: näytettävä keskustelu (piilotetut viestit suodatettu pois),
 *  - `aiheet`: haastattelun aiheet etenemispalkin palautusta varten,
 *  - `paattynyt`: tosi, jos haastattelu on jo päättynyt (`status === "loppu"`).
 */
export const HaastatteluJatkoResponse = z
  .object({
    historia: z.array(Viesti),
    aiheet: z.array(z.object({ nimi: z.string() })),
    paattynyt: z.boolean(),
    /**
     * Checkpointin tämänhetkinen keskustelun tila. Käyttöliittymä tarvitsee tätä
     * tunnistaakseen tilanteen, jossa aihe on juuri kuitattu valmiiksi
     * (`keskustelunTila === "uusi_aihe"` ja viimeinen viesti on assistentin
     * `jatka`-kuittaus) mutta seuraavan aiheen ensimmäistä kysymystä ei vielä
     * ehditty generoida — esim. sivu ladattiin uudelleen `aloitaAihe`-kutsun ja
     * sen valmistumisen välissä. Tällöin näkymä voi jatkaa aihesiirtymän
     * automaattisesti sen sijaan että jäisi näyttämään kuittausta ilman kysymystä.
     */
    keskustelunTila: KeskustelunTila.optional(),
  })
  .strict();
export type HaastatteluJatkoResponse = z.infer<typeof HaastatteluJatkoResponse>;
