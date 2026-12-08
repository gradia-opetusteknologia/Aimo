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

import { expect, test } from "@playwright/test";

/**
 * Infra-/selainreittien HTTP-sopimustestit.
 *
 * Sovelluslogiikka on siirretty TanStack `createServerFn`-funktioihin
 * (`app/api/serverFns/*`) keskitetyn auth-middlewaren taakse, joten vanhat
 * `/api/*`-BFF-reitit on poistettu. Server-fn:iä EI testata epävakaan
 * `/_serverFn/<base64>`-RPC-polun kautta; niiden logiikka katetaan
 * `bun test` -yksikkötesteillä (UIApp/test/** ja ProcessingApp/test/**,
 * esim. opintopolun virheluokitus `jakolinkkiClient.test.ts`:ssä).
 *
 * Tähän jäävät vain ne reitit, jotka infra/selain tarvitsee suoralla URL:lla
 * ilman sovelluksen JS:ää: terveys, uloskirjautuminen sekä robots/sitemap/favicon.
 */
test.describe("UIApp infra routes", () => {
  test("health returns 200 Ok", async ({ request }) => {
    const r = await request.get("/health");
    expect(r.ok()).toBeTruthy();
    expect(await r.text()).toContain("Ok");
  });

  test("logout redirects (302) to the configured logout URL", async ({ request }) => {
    const r = await request.get("/logout", { maxRedirects: 0 });
    expect(r.status()).toBe(302);
    // Oletus on Azure Easy Authin /.auth/logout, ellei AIMO_LOGOUT_URL ohita.
    const location = r.headers().location ?? "";
    expect(location.length).toBeGreaterThan(0);
  });

  test("robots.txt is served as text and points to the sitemap", async ({ request }) => {
    const r = await request.get("/robots.txt");
    expect(r.ok()).toBeTruthy();
    expect(r.headers()["content-type"] ?? "").toContain("text/plain");
    const body = await r.text();
    expect(body).toContain("User-agent: *");
    expect(body).toContain("Sitemap: /sitemap.xml");
  });

  test("sitemap.xml is served as XML with a urlset", async ({ request }) => {
    const r = await request.get("/sitemap.xml");
    expect(r.ok()).toBeTruthy();
    expect(r.headers()["content-type"] ?? "").toContain("xml");
    const body = await r.text();
    expect(body).toContain("<urlset");
    expect(body).toContain("</urlset>");
  });

  test("favicon.ico responds without content (204)", async ({ request }) => {
    const r = await request.get("/favicon.ico");
    expect(r.status()).toBe(204);
  });
});
