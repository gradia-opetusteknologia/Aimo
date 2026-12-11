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


# NOTE #1: Azure CLI must be installed and available in the PATH
# NOTE #2: 'az login' must be done before running this script
# NOTE #3: Give the PostgreSQL server with -PgHost (or the PGHOST environment variable), e.g.
#          '<prefix>ostubot-database' followed by the '.postgres.database.azure.com' suffix.
# NOTE #4: -WhatIf fetches a token and reports how pgpass.conf would change without writing it.


[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Alias('Host')]
  [string]$PgHost = $env:PGHOST,
  [Alias('Port')]
  [string]$PgPort = $env:PGPORT,
  [Alias('Database')]
  [string]$PgDatabase = $env:PGDATABASE,
  [Alias('User')]
  [string]$PgUser
)

Write-Host "Updating pgpass.conf using Azure AD token..." -ForegroundColor Green

Push-Location $PSScriptRoot

try {
  if ([string]::IsNullOrWhiteSpace($PgHost)) {
    Write-Host "PostgreSQL server is not set. Give -PgHost or set the PGHOST environment variable." -ForegroundColor Red
    exit 1
  }
  if ([string]::IsNullOrWhiteSpace($PgPort)) { $PgPort = "5432" }
  if ([string]::IsNullOrWhiteSpace($PgDatabase)) { $PgDatabase = "*" }

  if ([string]::IsNullOrWhiteSpace($PgUser)) {
    # Ensure Azure CLI login and derive current user for PGUSER
    $pgUserCandidate = az ad signed-in-user show --query 'userPrincipalName' -o tsv 2>$null
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($pgUserCandidate)) {
        $pgUserCandidate = az account show --query user.name --output tsv 2>$null
        if ([string]::IsNullOrWhiteSpace($pgUserCandidate)) {
        Write-Host "Azure CLI is not logged in. Run 'az login' and retry." -ForegroundColor Red
        exit 1
        }
    }
    $PgUser = $pgUserCandidate 
  }
  

  Write-Host "Getting Azure access token..." -ForegroundColor Cyan
  $token = az account get-access-token --resource https://ossrdbms-aad.database.windows.net --query accessToken --output tsv
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($token)) {
    Write-Host "Failed to acquire Azure access token." -ForegroundColor Red
    exit 1
  }

  $pgpassDir = Join-Path $env:APPDATA 'postgresql'
  $pgpassPath = Join-Path $pgpassDir 'pgpass.conf'

  $entry = "${PgHost}:${PgPort}:${PgDatabase}:${PgUser}:$token"
  $prefix = "${PgHost}:${PgPort}:${PgDatabase}:"

  $existingLines = @()
  $fileExists = Test-Path $pgpassPath
  if ($fileExists) {
    $existingLines = Get-Content -Path $pgpassPath -Encoding UTF8
  }

  $updated = $false
  $newLines = @()
  foreach ($line in $existingLines) {
    if ($line -and $line.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
      $newLines += $entry
      $updated = $true
    } else {
      $newLines += $line
    }
  }

  if (-not $updated) {
    $newLines += $entry
  }

  $action = if (-not $fileExists) { 'create' } elseif ($updated) { 'update the existing entry in' } else { 'append a new entry to' }
  if (-not $PSCmdlet.ShouldProcess($pgpassPath, "$action pgpass.conf for ${PgHost}")) {
    Write-Host "Dry run complete, nothing was changed." -ForegroundColor Green
    return
  }

  if (-not (Test-Path $pgpassDir)) { New-Item -ItemType Directory -Path $pgpassDir -Force -Confirm:$false | Out-Null }
  Set-Content -Path $pgpassPath -Value $newLines -Encoding utf8NoBOM -Confirm:$false

  if ($fileExists) {
    if ($updated) {
      Write-Host "Updated existing entry in: $pgpassPath" -ForegroundColor Green
    } else {
      Write-Host "Appended new entry to: $pgpassPath" -ForegroundColor Green
    }
  } else {
    Write-Host "Created new pgpass.conf at: $pgpassPath" -ForegroundColor Green
  }

  Write-Host "  Host: $PgHost" -ForegroundColor White
  Write-Host "  Port: $PgPort" -ForegroundColor White
  Write-Host "  Database: $PgDatabase" -ForegroundColor White
  Write-Host "  User: $PgUser" -ForegroundColor White
  Write-Host "  Password: [Azure Token]" -ForegroundColor White
  Write-Host "Note: Azure AD tokens are short-lived; re-run this when needed." -ForegroundColor Yellow
}
finally {
  Pop-Location
}


