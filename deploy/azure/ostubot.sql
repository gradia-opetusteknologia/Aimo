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
   ostubot.sql — root orchestrator. Run with: psql -v env=dev -f ostubot.sql
   Expects psql variable env (e.g. dev, test, prod) and invokes phase scripts.
   ============================================================================ */

\set ON_ERROR_STOP on

-- Require env passed in
\if :{?env}
\else
\echo ERROR: psql variable 'env' is not set. Invoke with -v env=dev (or test or prod).
\quit 3
\endif

\echo Running ostubot setup for env = :'env'

-- Phase 1: create DB, roles, AAD principals
\i ./sql/ostubot_phase1.sql

-- Phase 2: harden DB, schemas, grants, defaults
\i ./sql/ostubot_phase2.sql

\echo Completed ostubot setup for env = :'env'

