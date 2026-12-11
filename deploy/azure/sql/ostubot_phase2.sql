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
   02_setup_in_db.sql — run after 01_create_db.sql (already connected to ostubot-<env>)
   Hardens DB, creates schemas ostubot + langgraph, grants & defaults
   ============================================================================ */

\set ON_ERROR_STOP on

-- Require env passed in (e.g. -v env=dev). Not strictly needed if already connected,
-- but keeps invocation consistent and allows future env-specific logic.
\if :{?env}
\else
\echo ERROR: psql variable 'env' is not set. Invoke with -v env=dev (or test or prod).
\quit 3
\endif

-- Derive env-specific AAD migration principal role (same convention as phase1)
SELECT
  format('ostubot-migrationuser-%s', :'env') AS "UAMI_ROLE_MIGRATIONUSER"
\gset

DO $$
DECLARE
  db text := current_database();
BEGIN
  -- lock down PUBLIC defaults
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC;', db);

  -- runtime + migration roles can connect; ALSO grant TEMP explicitly
  EXECUTE format('GRANT CONNECT, TEMP ON DATABASE %I TO app_ro, app_rw, app_migration;', db);

  -- only migrations can CREATE at database level (needed if CREATE SCHEMA / EXTENSION)
  EXECUTE format('REVOKE CREATE ON DATABASE %I FROM PUBLIC, app_ro, app_rw;', db);
  EXECUTE format('GRANT  CREATE ON DATABASE %I TO app_migration;', db);
END$$;

-- tighten public schema
REVOKE ALL    ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- ensure app-owned schemas exist (owned by app_migration)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'ostubot') THEN
    EXECUTE 'CREATE SCHEMA ostubot AUTHORIZATION app_migration';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'langgraph') THEN
    EXECUTE 'CREATE SCHEMA langgraph AUTHORIZATION app_migration';
  END IF;
END$$;

-- runtime roles can USE the schemas
GRANT USAGE ON SCHEMA ostubot   TO app_ro, app_rw;
GRANT USAGE ON SCHEMA langgraph TO app_ro, app_rw;

-- no CREATE in app schemas for runtime roles
REVOKE CREATE ON SCHEMA ostubot   FROM PUBLIC, app_ro, app_rw;
REVOKE CREATE ON SCHEMA langgraph FROM PUBLIC, app_ro, app_rw;

-- migrations can CREATE in both schemas
GRANT CREATE ON SCHEMA ostubot   TO app_migration;
GRANT CREATE ON SCHEMA langgraph TO app_migration;

-- ---------- Default privileges for future objects by app_migration ----------
ALTER DEFAULT PRIVILEGES FOR ROLE app_migration IN SCHEMA ostubot
  GRANT SELECT ON TABLES TO app_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE app_migration IN SCHEMA ostubot
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;

ALTER DEFAULT PRIVILEGES FOR ROLE app_migration IN SCHEMA langgraph
  GRANT SELECT ON TABLES TO app_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE app_migration IN SCHEMA langgraph
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;

ALTER DEFAULT PRIVILEGES FOR ROLE app_migration IN SCHEMA ostubot
  GRANT USAGE, SELECT ON SEQUENCES TO app_ro, app_rw;
ALTER DEFAULT PRIVILEGES FOR ROLE app_migration IN SCHEMA langgraph
  GRANT USAGE, SELECT ON SEQUENCES TO app_ro, app_rw;

ALTER DEFAULT PRIVILEGES FOR ROLE app_migration IN SCHEMA ostubot
  GRANT EXECUTE ON FUNCTIONS TO app_ro, app_rw;
ALTER DEFAULT PRIVILEGES FOR ROLE app_migration IN SCHEMA langgraph
  GRANT EXECUTE ON FUNCTIONS TO app_ro, app_rw;

-- ---------- Also set defaults for the actual table owner (the AAD MI principal) ----------
-- New objects created by the migration principal (e.g. "ostubot-migrationuser-<env>")
-- should automatically be accessible to app roles.
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA ostubot   GRANT SELECT ON TABLES TO app_ro;',
  :'UAMI_ROLE_MIGRATIONUSER'
)\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA ostubot   GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;',
  :'UAMI_ROLE_MIGRATIONUSER'
)\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA langgraph GRANT SELECT ON TABLES TO app_ro;',
  :'UAMI_ROLE_MIGRATIONUSER'
)\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA langgraph GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;',
  :'UAMI_ROLE_MIGRATIONUSER'
)\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA ostubot   GRANT USAGE, SELECT ON SEQUENCES TO app_ro, app_rw;',
  :'UAMI_ROLE_MIGRATIONUSER'
)\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA langgraph GRANT USAGE, SELECT ON SEQUENCES TO app_ro, app_rw;',
  :'UAMI_ROLE_MIGRATIONUSER'
)\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA ostubot   GRANT EXECUTE ON FUNCTIONS TO app_ro, app_rw;',
  :'UAMI_ROLE_MIGRATIONUSER'
)\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA langgraph GRANT EXECUTE ON FUNCTIONS TO app_ro, app_rw;',
  :'UAMI_ROLE_MIGRATIONUSER'
)\gexec

-- ---------- Backfill: ensure existing objects are granted to app roles ----------
GRANT SELECT ON ALL TABLES IN SCHEMA ostubot   TO app_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA langgraph TO app_ro;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ostubot   TO app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA langgraph TO app_rw;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ostubot   TO app_ro, app_rw;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA langgraph TO app_ro, app_rw;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ostubot   TO app_ro, app_rw;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA langgraph TO app_ro, app_rw;

-- ---------- search_path: put langgraph first ----------
DO $$
DECLARE
  db text := current_database();
BEGIN
  -- Group roles
  EXECUTE format('ALTER ROLE app_ro        IN DATABASE %I SET search_path = langgraph, ostubot, public;', db);
  EXECUTE format('ALTER ROLE app_rw        IN DATABASE %I SET search_path = langgraph, ostubot, public;', db);
  EXECUTE format('ALTER ROLE app_migration IN DATABASE %I SET search_path = langgraph, ostubot, public;', db);
END$$;


