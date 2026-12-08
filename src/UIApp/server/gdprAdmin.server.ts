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
 * GDPR-tietopyynnön palvelinpuoli (BFF). UIApp ei avaa omaa DB-yhteyttä
 * vaan välittää kutsun ProcessingAppin sisäiselle rajapinnalle
 * (`POST /api/internal/admin/gdpr`). Pääkäyttäjävaltuutus tehdään
 * server-funktion `adminFnMiddleware`-portilla; kohdekäyttäjän tunniste
 * kuljetetaan rungossa (ei pyynnön omistajan entra-otsakkeissa).
 */

import type { TietopyyntoVastaus } from "@ostu/models";
import { processingAppFetch } from "~/api/fetchUtils";

const ENDPOINT = "/api/internal/admin/gdpr";
const TIMEOUT_MS = 15_000;

/** Kokoaa käyttäjän GDPR-tietopyynnön. Heittää, jos upstream ei vastaa OK:lla. */
export async function haeTietopyynto(tunniste: string): Promise<TietopyyntoVastaus> {
  const res = await processingAppFetch(
    ENDPOINT,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ tunniste }),
    },
    TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  return (await res.json()) as TietopyyntoVastaus;
}
