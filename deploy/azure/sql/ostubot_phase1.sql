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
   01_create_db.sql  — run in psql (connected to any DB, e.g. postgres)
   Creates AAD principals, roles, and the database ostubot-<env>
   ============================================================================ */

-- Stop on first error
\set ON_ERROR_STOP on

-- Require env passed in (e.g. -v env=dev)
\if :{?env}
\else
\echo ERROR: psql variable 'env' is not set. Invoke with -v env=dev (or test or prod).
\quit 3
\endif

-- Derive names from env
SELECT
  format('ostubot-appuser-%s', :'env')          AS "UAMI_ROLE_APPUSER",
  format('ostubot-migrationuser-%s', :'env')    AS "UAMI_ROLE_MIGRATIONUSER",
  format('ostubot-%s', :'env')                  AS "DBNAME",
  format('%I', format('ostubot-%s', :'env'))    AS "DBNAME_DQ"
\gset

-- Require UAMI_OID (objectId for the user-assigned managed identity)
\if :{?UAMI_OID}
\else
\echo ERROR: psql variable 'UAMI_OID' is not set. Provide it via -v UAMI_OID=<objectId> (from az identity show).
\quit 3
\endif

-- Make psql variable visible inside DO blocks
SELECT set_config('app.uami_role_appuser', :'UAMI_ROLE_APPUSER', false);
SELECT set_config('app.uami_role_migrationuser', :'UAMI_ROLE_MIGRATIONUSER', false);
SELECT set_config('app.uami_oid', :'UAMI_OID', false);

-- Create/ensure the OID-pinned mapping (apps & MIs use 'service')
DO $$
DECLARE
  v_role_appuser   text := current_setting('app.uami_role_appuser', true);
  v_role_migration text := current_setting('app.uami_role_migrationuser', true);
  v_uami_oid       text := current_setting('app.uami_oid', true);
BEGIN
  IF v_role_appuser IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role_appuser) THEN
    PERFORM * FROM pg_catalog.pgaadauth_create_principal_with_oid(
      v_role_appuser,
      v_uami_oid,
      'service',
      false,
      false
    );
  END IF;
  IF v_role_migration IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role_migration) THEN
    PERFORM * FROM pg_catalog.pgaadauth_create_principal_with_oid(
      v_role_migration,
      v_uami_oid,
      'service',
      false,
      false
    );
  END IF;
END$$;

-- Verify role exists; fail fast if not
DO $$
DECLARE
  v_role_appuser text := current_setting('app.uami_role_appuser', true);
  v_role_migration text := current_setting('app.uami_role_migrationuser', true);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role_appuser) THEN
    RAISE EXCEPTION 'AAD principal role % not found after creation. Check objectId and Entra admin configuration.', v_role_appuser;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role_migration) THEN
    RAISE EXCEPTION 'AAD principal role % not found after creation. Check objectId and Entra admin configuration.', v_role_migration;
  END IF;
END$$;

-- Create roles & grants
DO $$
DECLARE
  v_role_appuser text := current_setting('app.uami_role_appuser', true);
  v_role_migration text := current_setting('app.uami_role_migrationuser', true);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_ro') THEN CREATE ROLE app_ro; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN CREATE ROLE app_rw; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_migration') THEN CREATE ROLE app_migration; END IF;

  GRANT app_ro TO app_rw;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role_appuser) THEN
    EXECUTE format('GRANT app_rw TO %I', v_role_appuser);
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role_migration) THEN
    EXECUTE format('GRANT app_migration TO %I', v_role_migration);
  END IF;
END$$;

-- Create DB if missing, owned by app_migration
SELECT format('CREATE DATABASE %I OWNER app_migration', :'DBNAME')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'DBNAME')\gexec

\connect :DBNAME_DQ


