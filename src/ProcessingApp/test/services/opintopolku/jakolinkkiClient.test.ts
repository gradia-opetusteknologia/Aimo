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

import { afterEach, describe, expect, it } from "vitest";
import {
  haeOppija,
  jasennaJaValidoi,
  lataaFixtureOppija,
  OpintopolkuTuontiError,
  onFixtureViittaus,
} from "../../../app/services/opintopolku/jakolinkkiClient";

/**
 * `jasennaJaValidoi` on tuontivirheiden luokittelun ydin: se muuntaa raa'an
 * vastauksen joko `KoskiOppija`:ksi tai luokitellun {@link OpintopolkuTuontiError}
 * -virheen (`ei_json` / `skeema`). UI saa virheluokan, ei pino-jälkeä.
 */
describe("jasennaJaValidoi — virheluokitus", () => {
  it("kelvollinen Koski-JSON jäsentyy", () => {
    const oppija = jasennaJaValidoi(JSON.stringify({ opiskeluoikeudet: [] }));
    expect(oppija.opiskeluoikeudet).toEqual([]);
  });

  it("ei-JSON-vastaus → virheluokka 'ei_json'", () => {
    try {
      jasennaJaValidoi("<html>503 Service Unavailable</html>");
      throw new Error("odotettiin poikkeusta");
    } catch (err) {
      expect(err).toBeInstanceOf(OpintopolkuTuontiError);
      expect((err as OpintopolkuTuontiError).virheluokka).toBe("ei_json");
    }
  });

  it("JSON joka ei vastaa skeemaa → virheluokka 'skeema'", () => {
    try {
      jasennaJaValidoi(JSON.stringify({ jotain: "muuta" }));
      throw new Error("odotettiin poikkeusta");
    } catch (err) {
      expect(err).toBeInstanceOf(OpintopolkuTuontiError);
      expect((err as OpintopolkuTuontiError).virheluokka).toBe("skeema");
    }
  });

  it("virhe ei vuoda alustan pino-jälkeä, vain ymmärrettävän viestin", () => {
    try {
      jasennaJaValidoi("ei json");
      throw new Error("odotettiin poikkeusta");
    } catch (err) {
      const e = err as OpintopolkuTuontiError;
      expect(e.message).toContain("JSON");
      expect(e.message).not.toMatch(/\bat\s+.+:\d+:\d+/); // ei stack trace -rivejä
    }
  });

  it("skeemavirheen viesti ei sisällä Zod-yksityiskohtaa", () => {
    try {
      jasennaJaValidoi(JSON.stringify({ jotain: "muuta" }));
      throw new Error("odotettiin poikkeusta");
    } catch (err) {
      const e = err as OpintopolkuTuontiError;
      expect(e.virheluokka).toBe("skeema");
      // Vain geneerinen viesti: ei kentän nimeä, polkua tai "Required"-tyyppistä detaljia.
      expect(e.message).toBe("Koski-vastaus ei vastannut odotettua rakennetta");
    }
  });
});

/**
 * `haeOppija` muuntaa Koskin `/koski/api/opinnot/:secret`-vastauksen HTTP-statuksen
 * UI:lle näytettäväksi virheluokaksi. Koski palauttaa 404:n vanhentuneelle/
 * poistetulle/tuntemattomalle jakolinkille (SuoritusjakoRepository.get suodattaa
 * `voimassaAsti >= now`), joten 404 → "vanhentunut" eikä "yritä myöhemmin".
 */
describe("haeOppija — HTTP-statuksen virheluokitus (Koski-yhteensopiva)", () => {
  const apiUrl = "https://opintopolku.fi/koski/api/opinnot/abc123";
  const alkuperainenFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = alkuperainenFetch;
  });

  const stubFetch = (impl: (...args: unknown[]) => Promise<Response>) => {
    globalThis.fetch = impl as unknown as typeof fetch;
  };

  const odotaVirheluokka = async (status: number, virheluokka: string) => {
    stubFetch(async () => new Response("", { status }));
    await expect(haeOppija(apiUrl)).rejects.toMatchObject({
      virheluokka,
      name: "OpintopolkuTuontiError",
    });
  };

  it("404 → vanhentunut (Koski: notFound vanhentuneelle/tuntemattomalle linkille)", async () => {
    await odotaVirheluokka(404, "vanhentunut");
  });

  it("410 → vanhentunut", async () => {
    await odotaVirheluokka(410, "vanhentunut");
  });

  it("400 → validointi", async () => {
    await odotaVirheluokka(400, "validointi");
  });

  for (const status of [500, 502, 503, 504, 429, 403, 401]) {
    it(`${status} → http (palvelinpään/ohimenevä virhe)`, async () => {
      await odotaVirheluokka(status, "http");
    });
  }

  it("verkkovirhe (fetch heittää TypeErrorin) → verkko", async () => {
    stubFetch(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(haeOppija(apiUrl)).rejects.toMatchObject({ virheluokka: "verkko" });
  });

  it("aikakatkaisu (AbortError) → verkko", async () => {
    stubFetch(async () => {
      const e = new Error("aborted");
      e.name = "AbortError";
      throw e;
    });
    await expect(haeOppija(apiUrl, { timeoutMs: 10 })).rejects.toMatchObject({
      virheluokka: "verkko",
    });
  });

  it("200 + kelvollinen Koski-JSON → KoskiOppija", async () => {
    stubFetch(async () => new Response(JSON.stringify({ opiskeluoikeudet: [] }), { status: 200 }));
    const oppija = await haeOppija(apiUrl);
    expect(oppija.opiskeluoikeudet).toEqual([]);
  });

  it("200 + ei-JSON-runko → ei_json", async () => {
    stubFetch(async () => new Response("<html>503</html>", { status: 200 }));
    await expect(haeOppija(apiUrl)).rejects.toMatchObject({ virheluokka: "ei_json" });
  });

  it("200 + JSON joka ei vastaa skeemaa → skeema", async () => {
    stubFetch(async () => new Response(JSON.stringify({ jotain: "muuta" }), { status: 200 }));
    await expect(haeOppija(apiUrl)).rejects.toMatchObject({ virheluokka: "skeema" });
  });
});

describe("onFixtureViittaus — kehitysmoodin syöte", () => {
  it("tunnistaa fixture:-etuliitteen kehitysmoodissa", () => {
    const vanha = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      expect(onFixtureViittaus("fixture:oppija-perus")).toBe(true);
      expect(onFixtureViittaus("https://opintopolku.fi/koski/opinnot/abc")).toBe(false);
    } finally {
      process.env.NODE_ENV = vanha;
    }
  });

  it("tuotannossa fixture-viittausta ei hyväksytä ilman lippua", () => {
    const vanhaEnv = process.env.NODE_ENV;
    const vanhaLippu = process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES;
    process.env.NODE_ENV = "production";
    delete process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES;
    try {
      expect(onFixtureViittaus("fixture:oppija-perus")).toBe(false);
    } finally {
      process.env.NODE_ENV = vanhaEnv;
      if (vanhaLippu === undefined) delete process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES;
      else process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES = vanhaLippu;
    }
  });

  it("tuotannossa fixture-viittaus hyväksytään kun HELPER_SHOW_OPINTOPOLKU_FIXTURES=true", () => {
    const vanhaEnv = process.env.NODE_ENV;
    const vanhaLippu = process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES;
    process.env.NODE_ENV = "production";
    process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES = "true";
    try {
      expect(onFixtureViittaus("fixture:oppija-perus")).toBe(true);
      // Aidot jakolinkit eivät ole fixture-viittauksia riippumatta lipusta.
      expect(onFixtureViittaus("https://opintopolku.fi/koski/opinnot/abc")).toBe(false);
    } finally {
      process.env.NODE_ENV = vanhaEnv;
      if (vanhaLippu === undefined) delete process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES;
      else process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES = vanhaLippu;
    }
  });
});

describe("lataaFixtureOppija — oletushakemisto (dev-feature)", () => {
  it("lataa yksikkötestien fikstuurin ilman OPINTOPOLKU_FIXTURE_DIR-muuttujaa", async () => {
    const vanha = process.env.OPINTOPOLKU_FIXTURE_DIR;
    delete process.env.OPINTOPOLKU_FIXTURE_DIR;
    try {
      const oppija = await lataaFixtureOppija("fixture:oppija-perus");
      expect(Array.isArray(oppija.opiskeluoikeudet)).toBe(true);
      expect((oppija.opiskeluoikeudet ?? []).length).toBeGreaterThan(0);
    } finally {
      if (vanha === undefined) delete process.env.OPINTOPOLKU_FIXTURE_DIR;
      else process.env.OPINTOPOLKU_FIXTURE_DIR = vanha;
    }
  });
});
