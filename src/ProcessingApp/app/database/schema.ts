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

import {
  boolean,
  customType,
  integer,
  json,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const haastatteluAnalytiikka = pgTable("haastattelu_analytiikka", {
  threadId: text("thread_id").primaryKey(),
  tutkintoId: integer("tutkinto_id").notNull(),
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
});

export const tunnistustulokset = pgTable("tunnistustulokset", {
  id: serial("id").primaryKey(),
  threadId: text("thread_id")
    .notNull()
    .references(() => haastatteluAnalytiikka.threadId, { onDelete: "cascade" }),
  tutkintoId: integer("tutkinto_id").notNull(),
  tutkinnonOsaId: integer("tutkinnon_osa_id"),
  tunnistusTaso: varchar("tunnistus_taso", { length: 32 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const haastattelut = pgTable("haastattelut", {
  threadId: text("thread_id")
    .primaryKey()
    .references(() => haastatteluAnalytiikka.threadId, { onDelete: "cascade" }),
  suunnitelma: json("suunnitelma"),
  historia: json("historia"),
  raportti: json("raportti"),
  raporttiPdf: bytea("raportti_pdf"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
