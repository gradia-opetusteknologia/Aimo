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
# NOTE #3: Run after Easy Auth has been enabled for the UI app (Security -> Authentication)
#
# Rajaa raportointirajapinnan (/api/raportointi/*) Easy Authin ulkopuolelle, jotta Power BI ja
# muut raportointityökalut voivat kutsua sitä API-avaimella. Ilman rajausta Easy Auth ohjaa
# pyynnöt Microsoftin kirjautumissivulle ennen kuin Aimo ehtii tarkistaa avaimen.
#
# Listaan saa kuulua vain tämä polku: rajatuille poluille Easy Auth ei välitä käyttäjän
# tunnistetietoja, jolloin käyttöliittymän ja hallinnan kirjautuminen jäisi silmukkaan.
#
# `az containerapp auth update --excluded-paths` pilkkoo arvon väärin, joten skripti lukee
# nykyisen authConfigs/current-määrityksen, vaihtaa vain excludedPaths-kentän ja kirjoittaa
# määrityksen takaisin `az rest` -kutsulla. Muut asetukset (identity provider, rekisteröinti,
# kirjautumisen uudelleenohjaus) säilyvät ennallaan.
#
# -WhatIf lukee määrityksen ja kertoo, mitä muutettaisiin, mutta ei tallenna mitään.

[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$ResourceGroup,

  [Parameter(Mandatory = $true)]
  [ValidateSet('dev','test','prod')]
  [string]$Env,

  [string]$AppName = '',

  [string]$ApiVersion = '2026-01-01'
)

$ErrorActionPreference = 'Stop'
$raportointiPolku = '/api/raportointi/*'

if (-not $AppName) {
  $AppName = "ostubot-uiapp-$Env"
}

$subscriptionId = & az account show --query id -o tsv
if ($LASTEXITCODE -ne 0 -or -not $subscriptionId) {
  throw "Azure-tilausta ei löytynyt. Aja ensin 'az login'."
}

$url = "https://management.azure.com/subscriptions/$subscriptionId/resourceGroups/$ResourceGroup" +
  "/providers/Microsoft.App/containerApps/$AppName/authConfigs/current?api-version=$ApiVersion"

Write-Host "Luetaan Container Appin '$AppName' autentikaatiomääritys..." -ForegroundColor Green
$nykyinenJson = & az rest --method get --url $url 2>&1
if ($LASTEXITCODE -ne 0) {
  $virhe = $nykyinenJson | Out-String
  if ($virhe -match 'NotFound|ResourceNotFound') {
    throw "Container Appilla '$AppName' ei ole autentikaatiomääritystä. Kytke autentikaatio ensin päälle (Security -> Authentication) ja aja skripti sitten uudelleen."
  }
  throw "Autentikaatiomäärityksen lukeminen epäonnistui:`n$virhe"
}

$vastaus = $nykyinenJson | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] }
$nykyinen = ($vastaus | Out-String) | ConvertFrom-Json -Depth 50
if (-not $nykyinen.properties) {
  throw "Autentikaatiomäärityksestä puuttuu properties-osa, joten sitä ei muokata."
}

$properties = $nykyinen.properties
if (-not $properties.globalValidation) {
  $properties | Add-Member -NotePropertyName globalValidation -NotePropertyValue ([pscustomobject]@{})
}

$aiemmat = @($properties.globalValidation.excludedPaths | Where-Object { $_ })
Write-Host "Nykyiset rajatut polut: $(if ($aiemmat.Count) { $aiemmat -join ', ' } else { '(ei yhtään)' })"
if ($aiemmat.Count -eq 1 -and $aiemmat[0] -eq $raportointiPolku) {
  Write-Host "Rajaus '$raportointiPolku' on jo kunnossa, muutoksia ei tarvita." -ForegroundColor Green
  return
}
$poistettavat = @($aiemmat | Where-Object { $_ -ne $raportointiPolku })
if ($poistettavat.Count -gt 0) {
  Write-Host "Poistetaan rajauksesta muut polut: $($poistettavat -join ', ')" -ForegroundColor Yellow
}

if (-not $PSCmdlet.ShouldProcess($AppName, "excludedPaths = $raportointiPolku")) {
  return
}

$properties.globalValidation | Add-Member -Force -NotePropertyName excludedPaths -NotePropertyValue @($raportointiPolku)

# ShouldProcess above was the confirmation; the file cmdlets below must not ask again.
$bodyFile = New-TemporaryFile -Confirm:$false
try {
  @{ properties = $properties } | ConvertTo-Json -Depth 50 | Set-Content -Path $bodyFile -Encoding utf8NoBOM -Confirm:$false

  Write-Host "Tallennetaan rajaus '$raportointiPolku'..." -ForegroundColor Green
  $tulos = & az rest --method put --url $url --body "@$bodyFile" --headers 'Content-Type=application/json' 2>&1
  if ($LASTEXITCODE -ne 0) {
    $virhe = $tulos | Out-String
    if ($virhe -match 'AuthConfigListSecretsAuthorizationFailed') {
      throw ("Tallennus vaatii oikeuden 'Microsoft.App/containerApps/listSecrets/action'. Azure " +
             "huomioi tässä vain suoraan omalle tunnukselle annetut roolit: ryhmän kautta saatu " +
             "Owner tai Contributor ei riitä, vaikka se riittää kaikkeen muuhun. Anna itsellesi " +
             "Contributor-rooli suoraan resurssiryhmään ja aja skripti uudelleen.")
    }
    throw "Autentikaatiomäärityksen tallennus epäonnistui:`n$virhe"
  }
}
finally {
  Remove-Item -Path $bodyFile -ErrorAction SilentlyContinue -Confirm:$false
}

$tarkistus = & az rest --method get --url $url --query 'properties.globalValidation.excludedPaths' -o tsv
if ($LASTEXITCODE -ne 0) {
  # Tallennus onnistui jo; vain jälkitarkistuksen luku epäonnistui.
  Write-Host "Tallennettu, mutta tallennetun määrityksen luku epäonnistui. Tarkista rajaus portaalista." -ForegroundColor Yellow
  $global:LASTEXITCODE = 0
  return
}
Write-Host "Valmis. Easy Authin ulkopuolelle rajatut polut: $tarkistus" -ForegroundColor Green
