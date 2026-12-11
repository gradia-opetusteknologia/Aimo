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
# NOTE #3: podman CLI must be installed and available in the PATH
# NOTE #4: -WhatIf checks the registry, the release download links and the image tags in
#          the local zips, and lists what would be pushed. Nothing is downloaded, loaded
#          or pushed.


[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$AcrName,

  [string]$ProcessingApp = 'images/ostubot-processingapp',
  [string]$UiApp = 'images/ostubot-uiapp',

  # Release tag (e.g. '081226'). When given, the image zips are first downloaded from that
  # GitHub release into the paths above, overwriting any local copies.
  [string]$Release,
  [string]$ReleaseRepo = 'gradia-opetusteknologia/Aimo'
)

# Reads the image references (RepoTags) from the docker-archive tar inside an image zip
# without writing anything to disk: the tar is streamed until its manifest.json entry,
# which `podman save` writes last, so the whole archive is decompressed in memory.
function Get-ZipImageTags {
  param([Parameter(Mandatory = $true)][string]$ZipPath)

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $ZipPath).Path)
  try {
    $tarEntry = $zip.Entries | Where-Object { $_.Name -like '*.tar' } | Select-Object -First 1
    if (-not $tarEntry) { throw "No .tar file inside $ZipPath." }
    $stream = $tarEntry.Open()
    try {
      $header = New-Object byte[] 512
      while ($true) {
        $read = 0
        while ($read -lt 512) {
          $n = $stream.Read($header, $read, 512 - $read)
          if ($n -le 0) { throw "manifest.json not found in $ZipPath." }
          $read += $n
        }
        $name = [Text.Encoding]::ASCII.GetString($header, 0, 100).Trim([char]0)
        if (-not $name) { throw "manifest.json not found in $ZipPath." }
        $sizeText = [Text.Encoding]::ASCII.GetString($header, 124, 12).Trim([char]0, ' ')
        $size = if ($sizeText) { [Convert]::ToInt64($sizeText, 8) } else { 0 }
        $padded = [long]([Math]::Ceiling($size / 512) * 512)
        if ($name -eq 'manifest.json' -or $name -eq './manifest.json') {
          $data = New-Object byte[] $size
          $got = 0
          while ($got -lt $size) {
            $n = $stream.Read($data, $got, [int]($size - $got))
            if ($n -le 0) { break }
            $got += $n
          }
          $manifest = [Text.Encoding]::UTF8.GetString($data, 0, $got) | ConvertFrom-Json
          return @($manifest | ForEach-Object { $_.RepoTags } | Where-Object { $_ })
        }
        $buffer = New-Object byte[] 81920
        $left = $padded
        while ($left -gt 0) {
          $n = $stream.Read($buffer, 0, [int][Math]::Min($buffer.Length, $left))
          if ($n -le 0) { throw "Unexpected end of tar in $ZipPath." }
          $left -= $n
        }
      }
    }
    finally { $stream.Dispose() }
  }
  finally { $zip.Dispose() }
}

Push-Location $PSScriptRoot
try {
  $dryRun = [bool]$WhatIfPreference

  # Validate AcrName format
  if ($AcrName -like "*.azurecr.io*") {
    throw "AcrName should only be the registry name (e.g., 'myregistry'), not the full URL. Please remove '.azurecr.io' from '$AcrName'."
  }

  # Check if ACR exists
  Write-Host "Checking if ACR '$AcrName' exists..." -ForegroundColor Green
  & az acr show --name $AcrName --query "name" -o tsv > $null 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Azure Container Registry '$AcrName' not found or you don't have access to it. Make sure you are logged in ('az login') and have the correct subscription selected."
  }

  # Construct file paths
  $processingAppZip = "$ProcessingApp.zip"
  $processingAppTar = "$ProcessingApp.tar"
  $uiAppZip = "$UiApp.zip"
  $uiAppTar = "$UiApp.tar"

  if ($dryRun) {
    $acrLoginServer = "$AcrName.azurecr.io"
    if ($Release) {
      foreach ($zip in @($processingAppZip, $uiAppZip)) {
        $url = "https://github.com/$ReleaseRepo/releases/download/$Release/$(Split-Path $zip -Leaf)"
        try {
          $head = Invoke-WebRequest -Uri $url -Method Head -UseBasicParsing
          $length = $head.Headers['Content-Length'] | Select-Object -First 1
          $mb = if ($length) { " ({0:N0} MB)" -f ([long]$length / 1MB) } else { '' }
          Write-Host "What if: would download $url$mb -> $zip" -ForegroundColor Yellow
        }
        catch {
          throw "Release asset not available: $url ($($_.Exception.Message))"
        }
      }
      Write-Host "What if: the zips are not downloaded, so the tags below come from release '$Release'." -ForegroundColor Yellow
      $targets = @("ostubot-processingapp:$Release", "ostubot-uiapp:$Release")
    }
    else {
      $targets = @()
      foreach ($pair in @(@($processingAppZip, 'ostubot-processingapp'), @($uiAppZip, 'ostubot-uiapp'))) {
        $zip, $repo = $pair
        if (-not (Test-Path $zip)) { throw "Zip file not found: $zip" }
        $tags = @(Get-ZipImageTags -ZipPath $zip)
        if ($tags.Count -eq 0) { throw "No image tag found in $zip." }
        Write-Host "  $zip contains $($tags -join ', ')" -ForegroundColor Green
        $tag = if ($tags[0] -match ':([^:/]+)$') { $matches[1] } else { 'latest' }
        $targets += "${repo}:$tag"
      }
    }

    foreach ($target in $targets) {
      $repo, $tag = $target -split ':', 2
      $existing = @(az acr repository show-tags --name $AcrName --repository $repo -o tsv 2>$null | Where-Object { $_ })
      $note = if ($existing -contains $tag) { ' (tag already exists and would be overwritten)' } else { '' }
      Write-Host "What if: would push $acrLoginServer/$target$note" -ForegroundColor Yellow
    }
    Write-Host "Dry run complete, nothing was changed." -ForegroundColor Green
    # The tag listing above fails for a repository that does not exist yet (a first push);
    # that must not become the exit code a wrapper script passes on.
    $global:LASTEXITCODE = 0
    return
  }

  if (-not (Get-Command podman -ErrorAction SilentlyContinue)) {
    throw "podman was not found in PATH. Install Podman Desktop and make sure the Podman machine is running."
  }

  $source = if ($Release) { "release $Release" } else { "$processingAppZip and $uiAppZip" }
  if (-not $PSCmdlet.ShouldProcess("$AcrName.azurecr.io", "Push the container images from $source")) {
    return
  }
  # ShouldProcess above was the confirmation; the file cmdlets below must not ask again.
  $ConfirmPreference = 'None'

  if ($Release) {
    foreach ($zip in @($processingAppZip, $uiAppZip)) {
      $zipDir = Split-Path $zip -Parent
      if ($zipDir -and -not (Test-Path $zipDir)) {
        New-Item -ItemType Directory -Path $zipDir -Force | Out-Null
      }
      $url = "https://github.com/$ReleaseRepo/releases/download/$Release/$(Split-Path $zip -Leaf)"
      Write-Host "Downloading $url ..." -ForegroundColor Green
      Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
    }
  }

  # Check if zip files exist
  if (-not (Test-Path $processingAppZip)) {
    throw "Processing app zip file not found: $processingAppZip"
  }
  if (-not (Test-Path $uiAppZip)) {
    throw "UI app zip file not found: $uiAppZip"
  }

  # Check if tar files exist and remove them if they do
  if (Test-Path $processingAppTar) {
    Write-Host "Removing existing tar file: $processingAppTar" -ForegroundColor Yellow
    Remove-Item $processingAppTar -Force
    if (Test-Path $processingAppTar) {
      throw "Failed to remove existing tar file: $processingAppTar"
    }
    Write-Host "Successfully removed: $processingAppTar" -ForegroundColor Green
  }

  if (Test-Path $uiAppTar) {
    Write-Host "Removing existing tar file: $uiAppTar" -ForegroundColor Yellow
    Remove-Item $uiAppTar -Force
    if (Test-Path $uiAppTar) {
      throw "Failed to remove existing tar file: $uiAppTar"
    }
    Write-Host "Successfully removed: $uiAppTar" -ForegroundColor Green
  }

  # Extract zip files to tar files
  Write-Host "Extracting zip files to tar files..." -ForegroundColor Green
  $processingZipDir = Split-Path $processingAppZip -Parent
  $uiZipDir = Split-Path $uiAppZip -Parent
  
  Expand-Archive -Path $processingAppZip -DestinationPath $processingZipDir -Force
  if (-not (Test-Path $processingAppTar)) {
    throw "Failed to extract $processingAppZip - tar file not found after extraction: $processingAppTar"
  }
  Write-Host "Successfully extracted: $processingAppZip -> $processingAppTar" -ForegroundColor Green

  Expand-Archive -Path $uiAppZip -DestinationPath $uiZipDir -Force
  if (-not (Test-Path $uiAppTar)) {
    throw "Failed to extract $uiAppZip - tar file not found after extraction: $uiAppTar"
  }
  Write-Host "Successfully extracted: $uiAppZip -> $uiAppTar" -ForegroundColor Green

  Write-Host "Loading container images from tar files..." -ForegroundColor Green
  $processingLoadOutput = & podman load -i $processingAppTar 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to load $processingAppTar"
  }
  # Parse the loaded image name (output format: "Loaded image: imagename:tag" or "Loaded image(s): imagename:tag")
  $processingImageMatch = [regex]::Match($processingLoadOutput, 'Loaded image\(?s?\)?: (.+)$', 'Multiline')
  if (-not $processingImageMatch.Success) {
    throw "Failed to parse loaded image name from output: $processingLoadOutput"
  }
  $processingImageFull = $processingImageMatch.Groups[1].Value.Trim()
  # Extract just the tag from the image name (remove any localhost/ prefix and get the part after the colon)
  $processingTag = if ($processingImageFull -match ':([^:]+)$') { $matches[1] } else { 'latest' }
  Write-Host "Loaded processing app image: $processingImageFull (tag: $processingTag)" -ForegroundColor Green

  $uiLoadOutput = & podman load -i $uiAppTar 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to load $uiAppTar"
  }
  $uiImageMatch = [regex]::Match($uiLoadOutput, 'Loaded image\(?s?\)?: (.+)$', 'Multiline')
  if (-not $uiImageMatch.Success) {
    throw "Failed to parse loaded image name from output: $uiLoadOutput"
  }
  $uiImageFull = $uiImageMatch.Groups[1].Value.Trim()
  $uiTag = if ($uiImageFull -match ':([^:]+)$') { $matches[1] } else { 'latest' }
  Write-Host "Loaded UI app image: $uiImageFull (tag: $uiTag)" -ForegroundColor Green

  if ($Release -and ($processingTag -ne $Release -or $uiTag -ne $Release)) {
    Write-Host "Warning: the image tags differ from release '$Release'. The images are pushed with their own tags." -ForegroundColor Yellow
  }

  Write-Host "Getting ACR access token..." -ForegroundColor Green
  # Get JSON from stdout only; warnings/errors go to stderr and do not affect parsing
  $acrLoginOutput = az acr login --name $AcrName --expose-token --output json
  if ($LASTEXITCODE -ne 0) {
    # On error, capture full output (including stderr) for diagnostics
    $acrLoginError = az acr login --name $AcrName --expose-token --output json 2>&1
    throw "Failed to get ACR access token: $acrLoginError"
  }

  # Parse token from JSON output
  try {
    $tokenJson = $acrLoginOutput | ConvertFrom-Json
    # Use refreshToken as recommended by Azure CLI for docker/podman login
    $token = $tokenJson.refreshToken
    if (-not $token) {
      # Fallback to accessToken if refreshToken is not available
      $token = $tokenJson.accessToken
    }
  }
  catch {
    # The output is not printed: it may contain the access token.
    throw "Failed to parse the ACR token JSON returned by 'az acr login --expose-token'. Error: $_"
  }

  if (-not $token) {
    throw "Failed to extract token from ACR login response"
  }

  $acrLoginServer = "$AcrName.azurecr.io"
  Write-Host "Logging in to $acrLoginServer with podman..." -ForegroundColor Green
  $token | & podman login $acrLoginServer -u 00000000-0000-0000-0000-000000000000 --password-stdin
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to login to ACR with podman"
  }
  $podmanLoggedIn = $true

  Write-Host "Tagging container images..." -ForegroundColor Green
  & podman tag $processingImageFull "$acrLoginServer/ostubot-processingapp:$processingTag"
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to tag ostubot-processingapp"
  }

  & podman tag $uiImageFull "$acrLoginServer/ostubot-uiapp:$uiTag"
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to tag ostubot-uiapp"
  }

  Write-Host "Pushing container images to ACR..." -ForegroundColor Green
  & podman push "$acrLoginServer/ostubot-processingapp:$processingTag"
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to push ostubot-processingapp"
  }

  & podman push "$acrLoginServer/ostubot-uiapp:$uiTag"
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to push ostubot-uiapp"
  }

  Write-Host "Successfully pushed both images to ACR!" -ForegroundColor Green
  Write-Host "Pushed tags:" -ForegroundColor Green
  Write-Host "  $acrLoginServer/ostubot-processingapp:$processingTag" -ForegroundColor Green
  Write-Host "  $acrLoginServer/ostubot-uiapp:$uiTag" -ForegroundColor Green
}
catch {
  Write-Host "Error: $_" -ForegroundColor Red
  exit 1
}
finally {
  # Do not leave the ACR token in podman's credential store.
  if ($podmanLoggedIn) { & podman logout $acrLoginServer *> $null }
  Pop-Location
}

