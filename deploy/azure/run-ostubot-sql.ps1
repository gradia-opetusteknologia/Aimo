# SPDX-License-Identifier: LGPL-3.0-or-later
# Copyright (C) 2025-2026 Atostek Oy
#
# This file is part of Aimo.
#
# Aimo is free software: you can redistribute it and/or modify
# it under the terms of the GNU Lesser General Public License as
# published by the Free Software Foundation, either version 3 of the
# License, or (at your option) any later version.
#
# Aimo is distributed in the hope that it will be useful, but
# WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
# Lesser General Public License for more details.
#
# You should have received a copy of the GNU Lesser General Public
# License along with Aimo. If not, see
# <https://www.gnu.org/licenses/>.


# NOTE #1: psql must be installed and available in the PATH
# NOTE #2: Azure CLI must be installed and available in the PATH
# NOTE #3: 'az login' must be done before running this script
# NOTE #4: The script assumes that the database is named 'ostubot-<env>', rename when needed.
# NOTE #5: -WhatIf runs every check, connects to the server with a read-only query and
#          reports whether the environment's database already exists. ostubot.sql is not run.


[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('dev','test','prod')]
  [string]$Env,

  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$ResourceGroup,

  # PostgreSQL server name (subdomain only, e.g. '<prefix>ostubot-database')
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$PostgresName,

  # Name of the user-assigned managed identity used for DB access
  [string]$ManagedIdentityName = 'ostubot-uai-processing-db',

  # PostgreSQL user to log in as. Defaults to the signed-in Azure CLI user. When the Entra
  # administrator of the server is a group, give the group's display name here.
  [string]$PgUser
)

# Normalize to lowercase for consistency
$Env = $Env.ToLower()

Write-Host "Running ostubot SQL for environment: $Env" -ForegroundColor Green

Write-Host "Checking that 'psql' is available in PATH..." -ForegroundColor Green
$psqlVersion = psql --version 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Host "'psql' command not found or failed to run. Ensure PostgreSQL client (psql) is installed and available in PATH." -ForegroundColor Red
  Write-Host "PATH instructions: https://www.opentechguides.com/how-to/article/windows-11/222/path-environment-variable.html" -ForegroundColor Yellow
  exit 1
}
Write-Host "psql found, version: $psqlVersion" -ForegroundColor Green
Write-Host ""

Push-Location $PSScriptRoot
$pgVariables = @('PGHOST', 'PGUSER', 'PGPORT', 'PGDATABASE', 'PGPASSWORD')
$savedPgEnv = @{}

try {
  # Validate PostgresName format
  if ($PostgresName -like "*.postgres.database.azure.com*") {
    throw "PostgresName should only be the server name (e.g., 'esimerkkiostubot-database'), not the full URL. Please remove '.postgres.database.azure.com' from '$PostgresName'."
  }

  # Ensure the resource group exists before proceeding
  $rgExists = (az group exists --name $ResourceGroup).Trim().ToLower()
  if ($rgExists -ne 'true') {
    throw "Resource group '$ResourceGroup' not found. Create it first with: az group create -n $ResourceGroup -l SwedenCentral"
  }
  Write-Host "Resource group '$ResourceGroup' found." -ForegroundColor Green

  # Check if PostgreSQL server exists
  Write-Host "Checking if PostgreSQL server '$PostgresName' exists in resource group '$ResourceGroup'..." -ForegroundColor Green
  & az resource show --name $PostgresName --resource-group $ResourceGroup --resource-type Microsoft.DBforPostgreSQL/flexibleServers --query "name" -o tsv > $null 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "PostgreSQL flexible server '$PostgresName' not found in resource group '$ResourceGroup' or you don't have access to it. Make sure you are logged in ('az login') and have the correct subscription selected."
  }

  # Inline: Set connection env (expects az CLI login)
  Write-Host "Setting up PostgreSQL environment variables for Azure Database..." -ForegroundColor Green
  Write-Host ""

  # Ensure Azure CLI login and derive current user for PGUSER
  $pgUserCandidate = $PgUser
  if ([string]::IsNullOrWhiteSpace($pgUserCandidate)) {
    $pgUserCandidate = az ad signed-in-user show --query 'userPrincipalName' -o tsv 2>$null
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($pgUserCandidate)) {
      $pgUserCandidate = az account show --query user.name --output tsv 2>$null
      if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($pgUserCandidate)) {
        Write-Host "Azure CLI is not logged in. Run 'az login' and retry." -ForegroundColor Red
        exit 1
      }
    }
  }

  # Set environment variables for PostgreSQL connection. They are restored when the script
  # ends so the access token does not stay in the caller's session.
  foreach ($name in $pgVariables) { $savedPgEnv[$name] = [Environment]::GetEnvironmentVariable($name) }
  $env:PGHOST = "$PostgresName.postgres.database.azure.com"
  $env:PGUSER = $pgUserCandidate
  $env:PGPORT = "5432"
  $env:PGDATABASE = "postgres"

  Write-Host "Getting Azure access token..." -ForegroundColor Cyan
  $env:PGPASSWORD = az account get-access-token --resource https://ossrdbms-aad.database.windows.net --query accessToken --output tsv

  Write-Host "Environment variables set successfully!" -ForegroundColor Green
  Write-Host "Connection details:" -ForegroundColor Yellow
  Write-Host "  Host: $env:PGHOST" -ForegroundColor White
  Write-Host "  User: $env:PGUSER" -ForegroundColor White
  Write-Host "  Port: $env:PGPORT" -ForegroundColor White
  Write-Host "  Database: $env:PGDATABASE" -ForegroundColor White
  Write-Host "  Password: [Azure Token]" -ForegroundColor White
  Write-Host ""

  if (-not $env:PGPASSWORD) { throw "PGPASSWORD was not set (Azure token missing)" }

  # Resolve UAMI objectId (principalId) for psql variable UAMI_OID — simple name lookup
  Write-Host "Resolving managed identity objectId for '$ManagedIdentityName' in resource group '$ResourceGroup'..." -ForegroundColor Cyan
  $uamiOid = az identity list --resource-group $ResourceGroup --query "[?name=='$ManagedIdentityName'] | [0].principalId" --output tsv 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($uamiOid)) {
    Write-Host "Managed identity '$ManagedIdentityName' was not found in resource group '$ResourceGroup'." -ForegroundColor Red
    exit 1
  }
  Write-Host "Managed identity principalId (objectId): $uamiOid" -ForegroundColor Green

  $sqlFile = Join-Path $PSScriptRoot 'ostubot.sql'
  if (-not (Test-Path $sqlFile)) {
    throw "Cannot find ostubot.sql at $sqlFile"
  }

  if ($WhatIfPreference) {
    Write-Host "Testing the connection with a read-only query..." -ForegroundColor Cyan
    $dbName = "ostubot-$Env"
    $exists = psql -X -v ON_ERROR_STOP=1 -tAc "select count(*) from pg_database where datname = '$dbName'"
    if ($LASTEXITCODE -ne 0) {
      throw "Could not connect to '$env:PGHOST' as '$env:PGUSER'. Check the Entra administrator, -PgUser and the server firewall (databaseIpStart)."
    }
    $state = if ("$exists".Trim() -eq '1') { 'exists; ostubot.sql would re-apply its roles and grants' } else { 'does not exist yet; ostubot.sql would create it' }
    Write-Host "  Connected. Database '$dbName' $state." -ForegroundColor Green
    Write-Host "What if: would run psql -v env=$Env -v UAMI_OID=$uamiOid -f $sqlFile" -ForegroundColor Yellow
    Write-Host "Dry run complete, nothing was changed." -ForegroundColor Green
    return
  }

  if (-not $PSCmdlet.ShouldProcess($env:PGHOST, "Run ostubot.sql for environment '$Env'")) {
    return
  }

  # Pass env to psql orchestrator
  psql -v env=$Env -v UAMI_OID=$uamiOid -f $sqlFile | Out-Host
  if ($LASTEXITCODE -ne 0) {
    # psql exits with 2 when the connection fails, 3 when a statement fails.
    $hint = if ($LASTEXITCODE -eq 2) {
      " Could not connect to '$env:PGHOST' as '$env:PGUSER': check the Entra administrator, -PgUser and the server firewall (databaseIpStart)."
    } else { '' }
    throw "ostubot.sql failed (psql exited with code $LASTEXITCODE).$hint"
  }
}
finally {
  foreach ($name in $savedPgEnv.Keys) {
    [Environment]::SetEnvironmentVariable($name, $savedPgEnv[$name])
  }
  Pop-Location
}


