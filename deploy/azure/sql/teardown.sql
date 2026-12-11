-- SPDX-License-Identifier: LGPL-3.0-or-later
-- Copyright (C) 2025-2026 Atostek Oy
--
-- This file is part of Aimo.
--
-- Aimo is free software: you can redistribute it and/or modify
-- it under the terms of the GNU Lesser General Public License as
-- published by the Free Software Foundation, either version 3 of the
-- License, or (at your option) any later version.
--
-- Aimo is distributed in the hope that it will be useful, but
-- WITHOUT ANY WARRANTY; without even the implied warranty of
-- MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
-- Lesser General Public License for more details.
--
-- You should have received a copy of the GNU Lesser General Public
-- License along with Aimo. If not, see
-- <https://www.gnu.org/licenses/>.

/* ============================================================================
   teardown.sql — run in psql while connected to any DB other than ostubot-xxx
   Drops ostubot-xxx database, terminates sessions.
   ============================================================================ */

DO $$
BEGIN
  PERFORM pg_terminate_backend(pid)
  FROM pg_stat_activity
  WHERE datname = 'ostubot-xxx'
    AND pid <> pg_backend_pid();
END$$;

DROP DATABASE IF EXISTS "ostubot-xxx";

/* Uncomment below if you want to drop roles (careful if shared!) 
DROP ROLE IF EXISTS app_migration;
DROP ROLE IF EXISTS app_rw;
DROP ROLE IF EXISTS app_ro;
*/
