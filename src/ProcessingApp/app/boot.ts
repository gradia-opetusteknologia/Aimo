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
 * Palvelimen käynnistysorkestraatio (ympäristön validointi, ePerusteet-cache,
 * migraatiot, checkpointer-skeema, pg-pool ja drizzle-instanssi, ajastettu
 * siivous). Tämä moduuli ajetaan vain palvelinpuolella ja vain kerran:
 * idempotenssi varmistetaan `globalThis`-vartijalla, jotta dev-HMR ei aja
 * migraatioita uudelleen. `app/start.ts` laukaisee tämän kehityksessä ja
 * `app/server.ts` tuotannossa.
 */

import {
  DEFAULT_ACCESSIBILITY_STATEMENT,
  DEFAULT_LLM_CHAT_MODEL,
  DEFAULT_LLM_CHAT_REASONING_EFFORT,
  DEFAULT_LLM_THINK_REASONING_EFFORT,
  LLM_TIMEOUT_MULTIPLIER_DEFAULT,
  LlmReasoningEffort,
  normalizeLlmEndpoint,
  shouldBackfillLlmEndpoint,
} from "@ostu/models";
import { logger } from "@ostu/utils";
import { eq } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { scheduleDatabaseCleanup } from "../server/cleanup-database.js";
import { ensureCheckpointerSchemaSetup } from "../server/ensure-checkpointer-schema.js";
import { createMigrationPool, endAppPgPool, getAppPgPool } from "../server/pg-pool.js";
import { runMigrations } from "../server/run-migrations.js";
import * as schema from "./database/schema";
import { assertAzureContainerAppEnv } from "./env/azureEnv";
import { encryptApiKey } from "./services/llmKeyCrypto";

export type AppDatabase = NodePgDatabase<typeof schema>;

const DEVELOPMENT = process.env.NODE_ENV === "development";
const DB_CONNECT_RETRIES = process.env.DB_CONNECT_RETRIES
  ? Number.parseInt(process.env.DB_CONNECT_RETRIES, 10)
  : 3;

function validateEnv(): void {
  // LLM-asetukset (`OPENAI_*`) hallitaan nykyään tietokannan kautta
  // (`llm_asetukset`-singleton + hallinta-UI), joten ne eivät ole pakollisia
  // ympäristömuuttujia. `OPENAI_*` ovat sallittuja VAIN ei-tuotannossa (kehitys/
  // testit), joissa niillä siemennetään asetukset (`seedLlmAsetukset`) ja niitä
  // käytetään varakeinona (ks. langgraph/llmConfig.ts). Tuotannossa tietokanta on
  // ainoa lähde. Vain tietokantayhteyden vaatimat muuttujat ovat pakollisia
  // käynnistyksessä.
  const requiredEnvVars = ["PGHOST", "PGPORT", "PGDATABASE"];
  const missingEnvVars = requiredEnvVars.filter(
    (v) => !process.env[v] || process.env[v]?.trim() === "",
  );
  if (missingEnvVars.length > 0) {
    logger.error(
      `ERROR: Missing or empty required environment variables: ${missingEnvVars.join(", ")}`,
    );
    process.exit(1);
  }

  const raw = process.env.LLM_TIMEOUT_MULTIPLIER;
  if (raw !== undefined && raw.trim() !== "") {
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 0.7 || val > 3.0) {
      logger.error(
        `ERROR: LLM_TIMEOUT_MULTIPLIER must be a number between 0.7 and 3.0 (got "${raw}")`,
      );
      process.exit(1);
    }
    logger.info(`LLM_TIMEOUT_MULTIPLIER = ${val}`);
  }

  assertAzureContainerAppEnv();
}

async function connectToDatabase(pgPool: ReturnType<typeof getAppPgPool>): Promise<void> {
  const isInfinite = DB_CONNECT_RETRIES === 0;
  let attempts = 0;
  while (true) {
    attempts++;
    try {
      logger.info(`Attempting DB APP connect (Attempt ${attempts})...`);
      await pgPool.query("SELECT 1");
      logger.info("Database connection established successfully.");
      return;
    } catch (error) {
      const maxAttempts = isInfinite ? "infinity" : DB_CONNECT_RETRIES;
      logger.error(`Database connection failed on attempt ${attempts}/${maxAttempts}.`);
      if (!isInfinite && attempts >= DB_CONNECT_RETRIES) {
        logger.error("Could not connect to the database. Exiting.");
        throw error;
      }
      logger.info("Retrying in 5 seconds...");
      await new Promise((res) => setTimeout(res, 5000));
    }
  }
}

async function runBoot(): Promise<AppDatabase> {
  logger.info("Initializing server...");
  validateEnv();

  // --- Tietokannan alustus, migraatiot ja checkpointer ----------------------
  const migPool = await createMigrationPool();
  try {
    await runMigrations(migPool);
    await ensureCheckpointerSchemaSetup(migPool);
  } catch (e) {
    logger.error("Database migrations or checkpointer setup failed:", e);
    throw e;
  } finally {
    try {
      await migPool.end();
    } catch {}
  }

  const pgPool = getAppPgPool();
  (globalThis as { __appPgPool?: unknown }).__appPgPool = pgPool;

  await connectToDatabase(pgPool);

  const db = drizzle(pgPool, { schema });

  // Siemennä saavutettavuusseloste oletussisällöllä, jos taulu on tyhjä
  // (ensimmäinen käynnistys). Idempotentti: olemassa olevia rivejä ei
  // ylikirjoiteta, joten pääkäyttäjän muokkaukset (myös tyhjäksi jätetyt
  // kielet) säilyvät.
  await seedSaavutettavuusseloste(db);

  // Siemennä LLM-asetukset ympäristömuuttujista, jos taulu on
  // tyhjä (ensimmäinen käynnistys). Tämän jälkeen tietokanta on totuuslähde ja
  // env-arvoja käytetään vain varakeinona (ks. langgraph/llmConfig.ts).
  await seedLlmAsetukset(db);

  // Tutkintokonfiguraatio on puhtaasti tietokantapohjainen — ei
  // tiedosto- tai levyvälimuistilähteitä. Pääkäyttäjä hallinnoi tutkintoja
  // hallinta-UI:n kautta (lisää/muokkaa/poista), joka hakee datan ePerusteet/
  // TOTSU-rajapinnasta ja kirjoittaa sen tauluihin.

  if (!DEVELOPMENT && process.env.BUILD_TIMESTAMP) {
    logger.info(`Image build timestamp: ${process.env.BUILD_TIMESTAMP}`);
  }

  if (!DEVELOPMENT && process.env.APP_VERSION) {
    logger.info(`Application version: ${process.env.APP_VERSION}`);
  }

  // Päivittäinen tietokannan siivous (checkpointer, haastattelut, tilastot).
  try {
    scheduleDatabaseCleanup(pgPool);
  } catch (e) {
    logger.error("Failed to schedule database cleanup:", e);
  }

  registerGracefulShutdown();

  (globalThis as { __appDb?: AppDatabase }).__appDb = db;
  return db;
}

/**
 * Siemennä `saavutettavuusseloste`-taulu sisäänrakennetulla oletussisällöllä,
 * jos taulussa ei ole vielä yhtään riviä. `onConflictDoNothing`
 * suojaa kilpailutilanteilta (useampi instanssi käynnistyy yhtä aikaa) eikä
 * ylikirjoita olemassa olevaa sisältöä. Virheet lokitetaan, mutta ne eivät
 * kaada käynnistystä — tyhjä seloste palautuu UIAppille, mikä on hyväksyttävä
 * varatila.
 */
async function seedSaavutettavuusseloste(db: AppDatabase): Promise<void> {
  try {
    const existing = await db
      .select({ kieli: schema.saavutettavuusseloste.kieli })
      .from(schema.saavutettavuusseloste)
      .limit(1);
    if (existing.length > 0) return;

    await db
      .insert(schema.saavutettavuusseloste)
      .values([
        { kieli: "fi", sisaltoHtml: DEFAULT_ACCESSIBILITY_STATEMENT.fi },
        { kieli: "sv", sisaltoHtml: DEFAULT_ACCESSIBILITY_STATEMENT.sv },
        { kieli: "en", sisaltoHtml: DEFAULT_ACCESSIBILITY_STATEMENT.en },
      ])
      .onConflictDoNothing();
    logger.info("Seeded saavutettavuusseloste with default content (fi/sv/en).");
  } catch (e) {
    logger.error("Failed to seed saavutettavuusseloste:", e);
  }
}

/**
 * Päättelytasot envistä siemennettäville malleille. `OPENAI_*_REASONING_EFFORT`
 * kertoo tason eksplisiittisesti; ilman sitä chat jää tasottomaksi (`null` = ei
 * `reasoning`-parametria lainkaan) ja think saa oletustason. Sama semantiikka
 * kuin `langgraph/llmConfig.ts`:n env-varakeinossa.
 */
function envEfforts(): {
  chat: LlmReasoningEffort | null;
  think: LlmReasoningEffort | null;
} {
  const read = (name: string): LlmReasoningEffort | null => {
    const raw = process.env[name]?.trim();
    if (!raw) return null;
    const parsed = LlmReasoningEffort.safeParse(raw);
    if (parsed.success) return parsed.data;
    logger.warn(`Tuntematon ${name}-arvo '${raw}' ohitettiin llm_asetukset-siemennyksessä.`);
    return null;
  };
  return {
    chat: read("OPENAI_CHAT_REASONING_EFFORT"),
    think: read("OPENAI_THINK_REASONING_EFFORT") ?? DEFAULT_LLM_THINK_REASONING_EFFORT,
  };
}

/**
 * Varmista, että `llm_asetukset`-singletonissa on rivi.
 *
 * Kolme polkua:
 * 1. Riviä ei ole (ensimmäinen käynnistys) → INSERT oletuksilla / env-arvoilla.
 * 2. Rivi on, mutta `chat_model` on tyhjä (vanha siemen) → täytä mallikentät.
 * 3. Rivi on, mutta `endpoint` on tyhjä tai ei pääty `/v1`:een → korjaa envistä.
 *
 * Env-säännöt: mallit, päättelytasot, aikakatkaisu ja API-avain vain ei-tuotannossa
 * (`NODE_ENV !== production`). `OPENAI_ENDPOINT` luetaan myös tuotannossa, koska
 * Azure-deploy injektoi Foundry-osoitteen (`…/openai/v1/`) Container App -enviksi.
 * Kelvollista `/v1`-osoitetta ei ylikirjoiteta — pääkäyttäjä saa osoittaa muualle.
 * `onConflictDoNothing` suojaa kilpailulta, kun usea instanssi käynnistyy yhtä aikaa.
 */
async function seedLlmAsetukset(db: AppDatabase): Promise<void> {
  try {
    // Singleton: taulussa on korkeintaan yksi rivi (`id = 1`).
    const existing = await db
      .select({
        id: schema.llmAsetukset.id,
        chatModel: schema.llmAsetukset.chatModel,
        endpoint: schema.llmAsetukset.endpoint,
      })
      .from(schema.llmAsetukset)
      .limit(1);
    const row = existing[0];

    // --- Siemenarvot ---
    // Tuotannossa env ei saa yliajaa hallinta-UI:n tallentamia malleja/avainta.
    const envAllowed = process.env.NODE_ENV !== "production";

    // Chat-malli: env (dev/test) tai sisäänrakennettu oletus (`gpt-5.4`).
    const envChatModel = envAllowed ? process.env.OPENAI_CHAT_MODEL?.trim() : undefined;
    const chatModel = envChatModel || DEFAULT_LLM_CHAT_MODEL;
    // Think-malli: oma env, muuten sama kuin chat.
    const thinkModel = (envAllowed && process.env.OPENAI_THINK_MODEL?.trim()) || chatModel;

    // Päättelytasot seuraavat mallin lähdettä: envin mallille ei paisteta
    // oletustasoa, jota malli ei välttämättä tue (esim. `gpt-5.1-chat` + `minimal`
    // → 400). Sisäänrakennetulle oletusmallille käytetään oletustasoja.
    const { chat: chatReasoningEffort, think: thinkReasoningEffort } = envChatModel
      ? envEfforts()
      : { chat: DEFAULT_LLM_CHAT_REASONING_EFFORT, think: DEFAULT_LLM_THINK_REASONING_EFFORT };

    const rawMult = envAllowed ? process.env.LLM_TIMEOUT_MULTIPLIER : undefined;
    const timeoutMultiplier =
      rawMult !== undefined && rawMult.trim() !== "" && Number.isFinite(Number(rawMult))
        ? Number(rawMult)
        : LLM_TIMEOUT_MULTIPLIER_DEFAULT;

    // Osoite: luetaan aina (myös tuotanto). `/v1` → `/v1/` (kanoninen muoto).
    const endpointFromEnv = normalizeLlmEndpoint((process.env.OPENAI_ENDPOINT ?? "").trim());
    // Avain: vain dev/test. Tuotannossa jää tyhjäksi; pääkäyttäjä täyttää UI:ssa.
    const apiKey = envAllowed ? (process.env.OPENAI_API_KEY ?? "") : "";

    // --- Polku 1: ei riviä → ensimmäinen käynnistys ---
    if (!row) {
      await db
        .insert(schema.llmAsetukset)
        .values({
          id: 1,
          endpoint: endpointFromEnv,
          apiKey: encryptApiKey(apiKey),
          chatModel,
          chatReasoningEffort,
          thinkModel,
          thinkReasoningEffort,
          timeoutMultiplier: String(timeoutMultiplier),
        })
        .onConflictDoNothing();
      logger.info(`Seeded llm_asetukset (first boot, env=${envAllowed ? "dev/test" : "prod"}).`);
      return;
    }

    // --- Polut 2–3: rivi on olemassa, korjaa vain puuttuvat/vanhentuneet kentät ---
    // Älä koske apiKey:hin, äläkä kelvolliseen `/v1`-osoitteeseen (admin-override).
    const modelBackfill = !row.chatModel || row.chatModel.trim() === "";
    const endpointBackfill = endpointFromEnv !== "" && shouldBackfillLlmEndpoint(row.endpoint);
    if (!modelBackfill && !endpointBackfill) return;

    await db
      .update(schema.llmAsetukset)
      .set({
        ...(modelBackfill
          ? {
              chatModel,
              chatReasoningEffort,
              thinkModel,
              thinkReasoningEffort,
              timeoutMultiplier: String(timeoutMultiplier),
            }
          : {}),
        ...(endpointBackfill ? { endpoint: endpointFromEnv } : {}),
      })
      .where(eq(schema.llmAsetukset.id, 1));
    if (modelBackfill) {
      logger.info("Backfilled llm_asetukset model defaults (chat_model was empty).");
    }
    if (endpointBackfill) {
      logger.info("Backfilled llm_asetukset.endpoint from OPENAI_ENDPOINT.");
    }
  } catch (e) {
    // Siemennys ei saa kaataa bootia: LLM-asetukset voi täyttää myöhemmin UI:sta.
    logger.error("Failed to seed llm_asetukset:", e);
  }
}

/** Sulje pg-pool siististi SIGTERM/SIGINT-signaaleilla (kontin alasajo). */
function registerGracefulShutdown(): void {
  const g = globalThis as { __appShutdownRegistered?: boolean };
  if (g.__appShutdownRegistered) return;
  g.__appShutdownRegistered = true;

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    try {
      await endAppPgPool();
    } catch {}
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));
}

const g = globalThis as { __appBootPromise?: Promise<AppDatabase> };

// Idempotentti: aja boot vain kerran prosessin elinkaaren aikana.
g.__appBootPromise ??= runBoot();
export const bootPromise: Promise<AppDatabase> = g.__appBootPromise;

export const db: AppDatabase = await bootPromise;
