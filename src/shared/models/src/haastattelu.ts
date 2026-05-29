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
import { Kieli } from "./language";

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
const Vuosi = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    if (isNaN(num) || !Number.isInteger(num)) {
      throw new Error("year must be a valid integer");
    }
    return num as number;
  });
const Kuukausi = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    if (isNaN(num) || !Number.isInteger(num) || num < 1 || num > 12) {
      throw new Error("month must be an integer between 1 and 12");
    }
    return num as number;
  });
export const AmmatillinenKoulutus = z
  .object({
    tyyppi: z.literal("ammatillinenKoulutus"),
    tutkintoTaiPaaine: z.string(),
    ammattiTutkinnonAste: TutkinnonAste,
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
export type AmmatillinenKoulutus = z.infer<typeof AmmatillinenKoulutus>;
export const LukioKoulutus = z
  .object({
    tyyppi: z.literal("lukio"),
    tutkintoTaiPaaine: z.string(),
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
    tutkintoTaiPaaine: z.string(),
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
    tutkintoTaiPaaine: z.string(),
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
export type YliopistoKoulutus = z.infer<typeof YliopistoKoulutus>;
export const MuuKoulutus = z
  .object({
    tyyppi: z.literal("muu"),
    kuvaus: z.string(),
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
    kuvaus: z.string().optional(),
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
    kuvaus: z.string(),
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
          message: "Ulkomailla suoritettuja opintoja pitää olla vähintään yksi, kun suorittanut on true",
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
    tehtava: z.string(),
    tyonantaja: z.string(),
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
export const OpiskelijaProfiili = z
  .object({
    opinnot: OpiskelijaOpinnot,
    opinnotUlkomailla: OpinnotUlkomailla,
    luvatJaKortit: OpiskelijaLuvatJaKortit,
    tyokokemus: z.array(OpiskelijaTyokokemus),
  })
  .strict();
export type OpiskelijaProfiili = z.infer<typeof OpiskelijaProfiili>;
export type OpiskelijaProfiiliInput = z.input<typeof OpiskelijaProfiili>;
export const ViestinRooli = z.enum(["user", "assistant", "system"]);
export type ViestinRooli = z.infer<typeof ViestinRooli>;
export const ViestinTila = z.enum([
  "jatka",
  "uusi_aihe",
  "loppu",
  "virhe",
  "vastaus",
  "lisatieto",
]);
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
    intentio: VastauksenIntentio,
    analyysi: z.string(),
    aihe: z.string().optional(),
    seuraavaToiminto: SeuraavaToiminto.optional(),
  })
  .strict();
export type VastauksenAnalyysi = z.infer<typeof VastauksenAnalyysi>;
export const AloitaHaastatteluRequest = z
  .object({
    thread_id: z.string().optional(),
    kieli: Kieli,
    tutkinto_id: z.string(),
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
export const VastaaKysymykseenRequest = z
  .object({
    thread_id: z.string().optional(),
    viesti: z.union([
      z.string(),
      z.object({
        viesti: z.string(),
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
    nimi: z.string(),
    laajuus: z.number(),
    laajuusYksikko: z.string(),
    tutkintoNimike: z.string(),
  })
  .strict();
export type RaporttiTutkinto = z.infer<typeof RaporttiTutkinto>;
export const VapaaAjanOsaaminen = z
  .object({
    nimi: z.string(),
    vuodet: z.number().int().nullable().optional(),
    lisatiedot: z.array(z.string()).optional(),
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
  })
  .strict();
export type RaporttiAiempiOsaaminen = z.infer<typeof RaporttiAiempiOsaaminen>;
export type RaporttiOsaaminenKohtaUnitType = {
  type: "unit";
  nimi: string;
  tutkinnonOsaId?: number | null;
  laajuus?: number | null;
  taso: OsaamisTaso;
  analyysi?: string;
};
export type RaporttiOsaaminenKohtaGroupType = {
  type: "group";
  nimi: string | null;
  laajuusMin?: number | null;
  laajuusMax?: number | null;
  kuvaus?: string;
  osat?: RaporttiOsaaminenKohtaType[];
};
export type RaporttiOsaaminenKohtaType =
  | RaporttiOsaaminenKohtaUnitType
  | RaporttiOsaaminenKohtaGroupType;
export const RaporttiOsaaminenKohta: z.ZodType<RaporttiOsaaminenKohtaType> = z.lazy(() =>
  z.union([
    z
      .object({
        type: z.literal("unit"),
        nimi: z.string(),
        tutkinnonOsaId: z.number().nullable().optional(),
        laajuus: z.number().nullable().optional(),
        taso: OsaamisTaso,
        analyysi: z.string().optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("group"),
        nimi: z.string().nullable(),
        laajuusMin: z.number().nullable().optional(),
        laajuusMax: z.number().nullable().optional(),
        kuvaus: z.string().optional(),
        osat: z.array(RaporttiOsaaminenKohta).optional(),
      })
      .strict(),
  ]),
);
export type RaporttiOsaaminenKohta = z.infer<typeof RaporttiOsaaminenKohta>;
export const RaporttiData = z
  .object({
    yhteenveto: z.string(),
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
    }),
  })
  .strict();
export type RaporttiData = z.infer<typeof RaporttiData>;
export const RaporttiResponse = z
  .object({
    tutkinto: RaporttiTutkinto,
    raportti: z.union([z.string(), RaporttiData]).nullable(),
  })
  .strict();
export type RaporttiResponse = z.infer<typeof RaporttiResponse>;
export const HaastatteluHistoriaResponse = z.array(Viesti);
export type HaastatteluHistoriaResponse = z.infer<typeof HaastatteluHistoriaResponse>;
