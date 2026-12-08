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
 * Oma opintopolku -jakolinkin validointi ja normalisointi.
 *
 * Hyväksytään kaksi muotoa, joissa `<host>` on `opintopolku.fi` tai
 * `testiopintopolku.fi` ja `<id>` Koski-jakolinkin tunniste:
 *   - `https://<host>/koski/opinnot/<id>`      (selaimella avattava HTML-näkymä)
 *   - `https://<host>/koski/api/opinnot/<id>`  (sama resurssi JSON-muodossa)
 *
 * Kumpi tahansa hyväksytään syötteenä, mutta palvelinpuolen haku tehdään aina
 * `/koski/api/opinnot/<id>` -muotoon normalisoituna. Jos linkki ei vastaa
 * hyväksyttyä kaavaa, syöte hylätään eikä HTTP-pyyntöä tehdä lainkaan.
 */

/** Sallitut hostit. Tuotanto + Opetushallituksen testiympäristö. */
const SALLITUT_HOSTIT = new Set(["opintopolku.fi", "testiopintopolku.fi"]);

/** Jakolinkin tunnisteen sallittu merkistö. */
const ID_RE = /^[A-Za-z0-9_-]+$/;

export type JakolinkkiValidointiTulos =
  | { ok: true; apiUrl: string; host: string; id: string }
  | { ok: false };

/**
 * Validoi ja normalisoi jakolinkin. Palauttaa `ok: true` ja JSON-rajapinnan
 * URL:n (`/koski/api/opinnot/<id>`) tai `ok: false`, jos syöte ei kelpaa.
 */
export function validoiJaNormalisoiJakolinkki(input: string): JakolinkkiValidointiTulos {
  if (typeof input !== "string") return { ok: false };
  const trimmed = input.trim();
  if (!trimmed) return { ok: false };

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false };
  }

  if (url.protocol !== "https:") return { ok: false };
  if (!SALLITUT_HOSTIT.has(url.hostname)) return { ok: false };
  // Defense-in-depth: ei porttia eikä userinfoa. Lähtevä apiUrl rakennetaan joka
  // tapauksessa validoiduista paloista, mutta hylätään nämä eksplisiittisesti,
  // jottei turvallisuus nojaa pelkkään uudelleenrakennukseen — esim.
  // `https://evil.com@opintopolku.fi/...` (host ok, mutta userinfo) ja
  // `https://opintopolku.fi:8443/...` (poikkeava portti) torjutaan tässä.
  if (url.port || url.username || url.password) return { ok: false };
  // Ei query- tai fragment-osia jakolinkissä.
  if (url.search || url.hash) return { ok: false };

  // Polkurakenne: /koski/opinnot/<id> tai /koski/api/opinnot/<id>
  const segments = url.pathname.split("/").filter((s) => s.length > 0);
  let id: string | null = null;
  if (segments.length === 3 && segments[0] === "koski" && segments[1] === "opinnot") {
    id = segments[2];
  } else if (
    segments.length === 4 &&
    segments[0] === "koski" &&
    segments[1] === "api" &&
    segments[2] === "opinnot"
  ) {
    id = segments[3];
  }

  if (!id || !ID_RE.test(id)) return { ok: false };

  return {
    ok: true,
    apiUrl: `https://${url.hostname}/koski/api/opinnot/${id}`,
    host: url.hostname,
    id,
  };
}
