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
import {
  getKayttajaProfiili,
  getKieliasetukset,
  paivitaKieliasetukset,
  resolveAimoUser,
} from "../../app/services/usersService";
import { luoTestiDatabase, testiOid as oid } from "../fixtures/pgliteDatabase";

const { withDatabase, query } = luoTestiDatabase();

/**
 * `ui_kieli` ja `kysely_kieli` ovat kaksi erillistä
 * saraketta, ja UI kirjoittaa niitä eri hetkillä (käyttäjävalikko vs. kyselyn
 * aloitus). Testit todentavat että molemmat päätyvät kantaan eikä kirjoitus
 * nollaa toista — juuri tästä syntyy oire "valitsin ruotsin, mutta kysely
 * tarjoaa suomea".
 */
describe("kieliasetukset (aimo_users)", () => {
  it("uudella käyttäjällä molemmat kielet ovat NULL", async () => {
    await withDatabase(async () => {
      const kayttaja = await resolveAimoUser(oid("1"), "uusi@aimo.test");
      expect(await getKieliasetukset(kayttaja)).toEqual({ uiKieli: null, kyselyKieli: null });
    });
  });

  it("UI-kielen tallennus kirjoittaa vain ui_kieli:n", async () => {
    await withDatabase(async () => {
      const kayttaja = await resolveAimoUser(oid("2"), "ui@aimo.test");
      await paivitaKieliasetukset(kayttaja, { uiKieli: "sv" });
      expect(await getKieliasetukset(kayttaja)).toEqual({ uiKieli: "sv", kyselyKieli: null });
    });
  });

  it("kyselykielen tallennus kirjoittaa vain kysely_kieli:n", async () => {
    await withDatabase(async () => {
      const kayttaja = await resolveAimoUser(oid("3"), "kysely@aimo.test");
      await paivitaKieliasetukset(kayttaja, { kyselyKieli: "sv" });
      expect(await getKieliasetukset(kayttaja)).toEqual({ uiKieli: null, kyselyKieli: "sv" });
    });
  });

  it("erilliset kirjoitukset eivät ylikirjoita toisiaan", async () => {
    await withDatabase(async () => {
      const kayttaja = await resolveAimoUser(oid("4"), "molemmat@aimo.test");
      await paivitaKieliasetukset(kayttaja, { uiKieli: "sv" });
      await paivitaKieliasetukset(kayttaja, { kyselyKieli: "en" });
      expect(await getKieliasetukset(kayttaja)).toEqual({ uiKieli: "sv", kyselyKieli: "en" });
      // Pelkkä UI-kielen vaihto ei kosketa kyselykieltä.
      await paivitaKieliasetukset(kayttaja, { uiKieli: "fi" });
      expect(await getKieliasetukset(kayttaja)).toEqual({ uiKieli: "fi", kyselyKieli: "en" });
    });
  });

  it("molemmat sarakkeet voi tallentaa yhdellä kutsulla (kyselyn aloitus)", async () => {
    await withDatabase(async () => {
      const kayttaja = await resolveAimoUser(oid("5"), "aloita@aimo.test");
      await paivitaKieliasetukset(kayttaja, { uiKieli: "sv", kyselyKieli: "sv" });
      expect(await getKieliasetukset(kayttaja)).toEqual({ uiKieli: "sv", kyselyKieli: "sv" });
    });
  });

  it("profiili palauttaa molemmat kielet ja resolveAimoUser ei nollaa niitä", async () => {
    await withDatabase(async () => {
      const kayttaja = await resolveAimoUser(oid("6"), "profiili@aimo.test");
      await paivitaKieliasetukset(kayttaja, { uiKieli: "sv", kyselyKieli: "en" });
      // Sama käyttäjä palaa: `resolveAimoUser` ajaa INSERT ... ON CONFLICT,
      // joka päivittää vain UPN:n ja `last_seen_at`:n.
      const uudelleen = await resolveAimoUser(oid("6").toUpperCase(), "profiili@aimo.test");
      expect(uudelleen).toBe(kayttaja);
      expect(await getKayttajaProfiili(kayttaja, "profiili@aimo.test")).toEqual({
        entraUpn: "profiili@aimo.test",
        uiKieli: "sv",
        kyselyKieli: "en",
      });
    });
  });

  it("tuntematon kieliarvo kannassa luetaan null:ina", async () => {
    await withDatabase(async () => {
      const kayttaja = await resolveAimoUser(oid("7"), "roska@aimo.test");
      await query('UPDATE "aimo_users" SET "ui_kieli" = $1 WHERE "aimo_user_id" = $2', [
        "de",
        kayttaja,
      ]);
      expect(await getKieliasetukset(kayttaja)).toEqual({ uiKieli: null, kyselyKieli: null });
    });
  });
});
