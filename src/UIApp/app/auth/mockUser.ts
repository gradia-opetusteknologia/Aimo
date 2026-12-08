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

// Dev-/CI-oletusidentiteetti. Käytetään, kun alusta ei ole Azure Container Apps
// eikä `AIMO_SIMULATED_ENTRA_OID/UPN` -ympäristömuuttujia ole asetettu. Tällöin
// `bun dev` toimii ilman lisätoimia ja kaikki käyttäjäkohtainen tallennus
// (istunnot, raportit, kieliasetukset) toimii myös paikallisesti.
export const MOCK_ENTRA_UPN = "dev.user@example.local";
export const MOCK_ENTRA_OID = "00000000-0000-0000-0000-000000000001";
