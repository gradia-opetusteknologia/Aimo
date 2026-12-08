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

import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorizeThreadAccess, resolveRequestUser } from "../../app/auth/serverAuth";
import { getThreadOwner } from "../../app/services/istunnotService";
import { resolveAimoUser } from "../../app/services/usersService";

vi.mock("../../app/services/istunnotService", () => ({ getThreadOwner: vi.fn() }));
vi.mock("../../app/services/usersService", () => ({ resolveAimoUser: vi.fn() }));

const OMISTAJA = "11111111-1111-4111-8111-111111111111";
const TOINEN = "22222222-2222-4222-8222-222222222222";
const THREAD = "thread-1";

function pyynto(otsakkeet: Record<string, string> = {}): Request {
  return new Request("http://processingapp/api/internal/haastatteluHistoria", {
    headers: otsakkeet,
  });
}

beforeEach(() => {
  vi.mocked(getThreadOwner).mockReset();
  vi.mocked(resolveAimoUser).mockReset();
  vi.mocked(resolveAimoUser).mockImplementation(async (oid) =>
    oid === "oid-omistaja" ? OMISTAJA : TOINEN,
  );
});

describe("resolveRequestUser", () => {
  it("ilman x-entra-oid-otsaketta käyttäjää ei ole", async () => {
    expect(await resolveRequestUser(pyynto())).toBeNull();
    expect(await resolveRequestUser(pyynto({ "x-entra-oid": "   " }))).toBeNull();
    expect(resolveAimoUser).not.toHaveBeenCalled();
  });

  it("resolvoi AimoUserId:n otsakkeista", async () => {
    const user = await resolveRequestUser(
      pyynto({ "x-entra-oid": "oid-omistaja", "x-entra-upn": "opiskelija@oppilaitos.fi" }),
    );
    expect(user).toEqual({
      aimoUserId: OMISTAJA,
      entraOid: "oid-omistaja",
      entraUpn: "opiskelija@oppilaitos.fi",
    });
  });
});

describe("authorizeThreadAccess (IDOR-suoja haastattelusäikeille)", () => {
  it("ilman identiteettiä vastaa 401 eikä lue säiettä", async () => {
    const tulos = await authorizeThreadAccess(pyynto(), THREAD);
    expect(tulos.ok).toBe(false);
    if (!tulos.ok) expect(tulos.response.status).toBe(401);
    expect(getThreadOwner).not.toHaveBeenCalled();
  });

  it("toisen käyttäjän säikeeseen vastaa 403", async () => {
    vi.mocked(getThreadOwner).mockResolvedValue(OMISTAJA);
    const tulos = await authorizeThreadAccess(pyynto({ "x-entra-oid": "oid-toinen" }), THREAD);
    expect(tulos.ok).toBe(false);
    if (!tulos.ok) {
      expect(tulos.response.status).toBe(403);
      expect(tulos.response.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("omistaja pääsee omaan säikeeseensä", async () => {
    vi.mocked(getThreadOwner).mockResolvedValue(OMISTAJA);
    const tulos = await authorizeThreadAccess(pyynto({ "x-entra-oid": "oid-omistaja" }), THREAD);
    expect(tulos).toEqual({
      ok: true,
      user: { aimoUserId: OMISTAJA, entraOid: "oid-omistaja", entraUpn: null },
    });
  });

  it("omistajattomaan säikeeseen ei päästetä ketään (T-12)", async () => {
    vi.mocked(getThreadOwner).mockResolvedValue(null);
    for (const oid of ["oid-omistaja", "oid-toinen"]) {
      const tulos = await authorizeThreadAccess(pyynto({ "x-entra-oid": oid }), THREAD);
      expect(tulos.ok).toBe(false);
      if (!tulos.ok) {
        // Sama vastaus kuin tuntemattomalle säikeelle: olemassaoloa ei paljasteta.
        expect(tulos.response.status).toBe(404);
        expect(await tulos.response.json()).toEqual({ error: "Unknown thread_id" });
        expect(tulos.response.headers.get("Cache-Control")).toBe("no-store");
      }
    }
  });
});
