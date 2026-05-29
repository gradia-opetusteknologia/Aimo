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

export const HaastatteluAnalytiikkaTila = z.enum(["aktiivinen", "paattynyt", "raportti_luotu"]);
export type HaastatteluAnalytiikkaTila = z.infer<typeof HaastatteluAnalytiikkaTila>;
export const HaastatteluAnalytiikkaRivi = z
  .object({
    threadId: z.string(),
    tutkintoId: z.number(),
    kieli: z.string(),
    tila: HaastatteluAnalytiikkaTila,
    aloitettu: z.string(),
    viimeinenAktiivisuus: z.string(),
    paattynyt: z.string().nullable(),
    raporttiLuotu: z.string().nullable(),
    viestienMaaraKayttaja: z.number(),
    viestienMaaraAssistentti: z.number(),
    aiheitaYhteensa: z.number().nullable(),
    osaamistaMaara: z.number().nullable(),
    jonkinVerranOsaamistaMaara: z.number().nullable(),
    eiTunnistettuMaara: z.number().nullable(),
  })
  .strict();
export type HaastatteluAnalytiikkaRivi = z.infer<typeof HaastatteluAnalytiikkaRivi>;
export const HaastatteluAnalytiikkaYhteenvetoTutkinnoittain = z
  .object({
    tutkintoId: z.number(),
    aloitettuja: z.number(),
    valmiita: z.number(),
    valmistumisProsentti: z.number(),
    keskiarvoMinuuttia: z.number().nullable(),
  })
  .strict();
export type HaastatteluAnalytiikkaYhteenvetoTutkinnoittain = z.infer<
  typeof HaastatteluAnalytiikkaYhteenvetoTutkinnoittain
>;
export const HaastatteluAnalytiikkaAikasarjapiste = z
  .object({
    paiva: z.string(),
    aloitettuja: z.number(),
    paattyneita: z.number(),
  })
  .strict();
export type HaastatteluAnalytiikkaAikasarjapiste = z.infer<
  typeof HaastatteluAnalytiikkaAikasarjapiste
>;
