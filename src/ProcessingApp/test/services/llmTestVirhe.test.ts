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

import { describe, expect, it } from "vitest";
import { apiAvainPuuttuu, tunnistaLlmTestivirhe } from "../../app/services/llmTestVirhe";

describe("apiAvainPuuttuu", () => {
  it("tunnistaa tyhjän ja pelkän whitespace-avaimen", () => {
    expect(apiAvainPuuttuu("")).toBe(true);
    expect(apiAvainPuuttuu("   ")).toBe(true);
  });

  it("hyväksyy täytetyn avaimen", () => {
    expect(apiAvainPuuttuu("sk-test")).toBe(false);
  });
});

describe("tunnistaLlmTestivirhe", () => {
  it("kartoittaa OpenAI-SDK:n Missing credentials -viestin", () => {
    const sdk =
      "Missing credentials. Please pass an `apiKey`, `workloadIdentity`, `adminAPIKey`, " +
      "or set the `OPENAI_API_KEY` or `OPENAI_ADMIN_KEY` environment variable.";
    expect(tunnistaLlmTestivirhe(sdk)).toBe("missing_api_key");
  });

  it("jättää tuntemattoman virheen kartoittamatta", () => {
    expect(tunnistaLlmTestivirhe("401 Incorrect API key provided")).toBeUndefined();
  });
});
