/**
 * SPDX-License-Identifier: LGPL-3.0-or-later
 * Copyright (C) 2025-2026 Atostek Oy
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  AZURE_REQUIRED_ENV_VARS,
  getMissingEnvVars,
  isOnContainerApps,
} from "../../app/env/azureEnv";

const ENV_KEYS = [
  "CONTAINER_APP_NAME",
  "INTERNAL_AUTH_SECRET",
  "LLM_KEY_ENC_KEY",
  "AIMO_API_KEY_PEPPER",
] as const;

describe("azureEnv", () => {
  const saved: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  function snapshotEnv(): void {
    for (const key of ENV_KEYS) saved[key] = process.env[key];
  }

  it("isOnContainerApps on true kun CONTAINER_APP_NAME on asetettu", () => {
    snapshotEnv();
    process.env.CONTAINER_APP_NAME = "ostubot-processingapp-dev";
    expect(isOnContainerApps()).toBe(true);
  });

  it("isOnContainerApps on false paikallisessa kehityksessä", () => {
    snapshotEnv();
    delete process.env.CONTAINER_APP_NAME;
    expect(isOnContainerApps()).toBe(false);
  });

  it("getMissingEnvVars palauttaa puuttuvat Azure-salaisuudet", () => {
    snapshotEnv();
    delete process.env.INTERNAL_AUTH_SECRET;
    process.env.LLM_KEY_ENC_KEY = "enc-key";
    process.env.AIMO_API_KEY_PEPPER = "pepper";

    expect(getMissingEnvVars(AZURE_REQUIRED_ENV_VARS)).toEqual(["INTERNAL_AUTH_SECRET"]);
  });
});
