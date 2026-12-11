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
# NOTE #3: The environment is one of 'dev', 'test', 'prod'.
# NOTE #4: -WhatIf runs Azure's what-if analysis and lists the Key Vault secrets that would
#          be created. Nothing is deployed, granted or written.


[CmdletBinding(SupportsShouldProcess = $true)]
param(
  # Environment is only relevant for phase 2; for phase 1 the template is environment-agnostic.
  [Parameter(Mandatory = $false)]
  [ValidateSet('dev','test','prod')]
  [string]$Env,

  [Parameter(Mandatory = $true)]
  [ValidateSet('1','2')]
  [string]$RunPhase,

  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$ResourceGroup,

  # Deployment mode: Incremental (default) only adds/updates, Complete removes resources not in
  # template. Each phase deploys only part of the resources, so Complete would delete the other
  # phase's resources (database, Key Vault, other environments); it is allowed with -WhatIf only.
  [ValidateSet('Incremental','Complete')]
  [string]$Mode = 'Incremental',

  # Set to $true when the VNet already exists with subnets in use (prevents Azure
  # from trying to delete existing subnets). Default is $false for first-time deployment.
  [bool]$UseExistingVnet = $false,

  # Key Vault whose secrets are initialized before a phase 2 deployment, also passed to
  # Bicep as keyVaultName. Resolved automatically from the resource group when omitted.
  [string]$KeyVaultName,

  # Image tag for this run only, overriding containerTag in ostubot.bicep. Use it when an
  # infrastructure change must not also change which application version is running: a
  # stale containerTag would otherwise move the apps to a different image.
  [string]$ContainerTag,

  # Authentication client secret to restore when it can no longer be read from the UI app.
  # Recreating the managed environment deletes the apps with it, and neither Azure nor
  # Entra hands the value back afterwards, so it has to be captured beforehand and passed
  # in here. Without it the 'http-auth' sidecar comes up without its secret and login
  # breaks. Leave unset for a normal deployment: the value is then read from the app.
  [string]$UiAuthClientSecret,

  # Additional ostubot.bicep parameters as 'name=value' strings, passed to the deployment
  # after the ones this script sets, so they win; only -KeyVaultName, when given, wins over
  # a keyVaultName entry here. Lets a wrapper script keep its own settings (e.g.
  # resourcePrefix, databaseIpStart) without editing ostubot.bicep.
  [string[]]$BicepParameters = @()
)

# Reads the default value of a `param <name> string = '<value>'` line from the Bicep
# template. The deployment settings live in the template, so the few of them this script
# has to act on are read back from there. Returns $null when the parameter is missing.
function Get-BicepParamDefault {
  param(
    [Parameter(Mandatory = $true)][AllowEmptyString()][string]$TemplateText,
    [Parameter(Mandatory = $true)][string]$Name
  )

  $match = [regex]::Match($TemplateText, "(?m)^param\s+$Name\s+string\s*=\s*'([^']*)'")
  if (-not $match.Success) { return $null }
  return $match.Groups[1].Value
}

# Returns the value the deployment will use for a template parameter: the last
# '<name>=<value>' entry in -BicepParameters wins over the template default.
function Get-EffectiveBicepParam {
  param(
    [Parameter(Mandatory = $true)][AllowEmptyString()][string]$TemplateText,
    [Parameter(Mandatory = $true)][string]$Name,
    [string[]]$Overrides = @()
  )

  $override = @($Overrides | Where-Object { $_ -like "$Name=*" }) | Select-Object -Last 1
  if ($override) { return $override.Substring($Name.Length + 1) }
  return Get-BicepParamDefault -TemplateText $TemplateText -Name $Name
}

# Checks that the container images phase 2 would deploy are in the registry. A missing tag
# only shows up as a Container App revision that never starts, long into the deployment.
# Returns the images that are missing; images outside an Azure Container Registry, or
# whose name cannot be resolved here, are not checked.
function Get-MissingContainerImages {
  param(
    [Parameter(Mandatory = $true)][AllowEmptyString()][string]$TemplateText,
    [string[]]$Overrides = @()
  )

  $values = @{}
  foreach ($name in @('resourcePrefix', 'acrName', 'containerTag')) {
    $values[$name] = Get-EffectiveBicepParam -TemplateText $TemplateText -Name $name -Overrides $Overrides
  }
  $expand = {
    param([string]$text)
    foreach ($name in $values.Keys) { $text = $text.Replace("`${$name}", "$($values[$name])") }
    return $text
  }
  $values['acrName'] = & $expand $values['acrName']

  $missing = @()
  foreach ($param in @('processingImage', 'uiImage')) {
    $image = & $expand (Get-EffectiveBicepParam -TemplateText $TemplateText -Name $param -Overrides $Overrides)
    if (-not $image -or $image -match '\$\{' -or $image -notmatch '^([a-z0-9]+)\.azurecr\.io/([^:]+):(.+)$') {
      Write-Host "  Not checking image '$image' ($param)." -ForegroundColor DarkGray
      continue
    }
    $registry, $repository, $tag = $Matches[1], $Matches[2], $Matches[3]

    $stderr = [System.Collections.Generic.List[string]]::new()
    $tags = @(az acr repository show-tags --name $registry --repository $repository -o tsv 2>&1 |
      ForEach-Object { if ($_ -is [System.Management.Automation.ErrorRecord]) { $stderr.Add("$_") } else { "$_".Trim() } })
    if ($LASTEXITCODE -ne 0 -and "$stderr" -notmatch 'is not found') {
      Write-Host "  Could not list the tags of ${registry}/${repository}; not checking it: $stderr" -ForegroundColor Yellow
      continue
    }
    if ($tags -contains $tag) {
      Write-Host "  $image is in the registry." -ForegroundColor Green
    }
    else {
      $missing += $image
    }
  }
  $global:LASTEXITCODE = 0
  return $missing
}

# Bicep names the vault '<resourcePrefix>ostubotkv'. resourcePrefix is a Bicep parameter
# this script does not know, so the vault is located by its name suffix.
function Resolve-KeyVaultName {
  param(
    [Parameter(Mandatory = $true)][string]$ResourceGroup,
    [string]$VaultName
  )

  if ($VaultName) { return $VaultName }

  $suffix = 'ostubotkv'
  # @() must wrap the whole pipeline: a single match would otherwise come back as a
  # string, and $found[0] would then return its first character instead of the name.
  $found = @(az keyvault list --resource-group $ResourceGroup --query "[?ends_with(name, '$suffix')].name" -o tsv | Where-Object { $_ })
  if ($found.Count -eq 0) {
    throw "No Key Vault ending in '$suffix' found in resource group '$ResourceGroup'. Run phase 1 first."
  }
  if ($found.Count -gt 1) {
    throw "Resource group contains several vaults ending in '$suffix': $($found -join ', '). Pass the correct one with -KeyVaultName."
  }
  return $found[0]
}

# Creates the Key Vault secrets when they are missing. The values are not set in Bicep
# because ARM's `newGuid()` would draw a new value on every deployment: `llm-key-enc-key`
# and `api-key-pepper` must stay the same, or stored LLM keys and reporting API keys
# stop working.
#
# -ReportOnly only reports what would be granted and created.
function Initialize-KeyVaultSecrets {
  param(
    [Parameter(Mandatory = $true)][string]$ResourceGroup,
    [Parameter(Mandatory = $true)][string]$Environment,
    [Parameter(Mandatory = $true)][string]$VaultName,
    [switch]$ReportOnly
  )

  Write-Host "Initializing secrets in Key Vault '$VaultName'..." -ForegroundColor Green

  $scope = az keyvault show --name $VaultName --query id -o tsv
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($scope)) {
    throw "Could not read Key Vault '$VaultName'."
  }

  # The vault is RBAC based, so Owner on the resource group is not enough on its own to
  # read or write secrets: that needs a data plane role. Access is tried first, and the
  # role is granted only when it is missing (inherited assignments count as well).
  az keyvault secret list --vault-name $VaultName --maxresults 1 -o none 2>$null
  if ($LASTEXITCODE -ne 0 -and $ReportOnly) {
    Write-Host "  What if: would grant the deployer 'Key Vault Secrets Officer' on $VaultName and create the missing secrets." -ForegroundColor Yellow
    return
  }
  if ($LASTEXITCODE -ne 0) {
    $deployerOid = az ad signed-in-user show --query id -o tsv 2>$null
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($deployerOid)) {
      throw "Could not resolve the signed-in user's objectId. Run 'az login' and try again."
    }

    Write-Host "Granting the deployer 'Key Vault Secrets Officer' on $VaultName..." -ForegroundColor Cyan
    az role assignment create --assignee-object-id $deployerOid --assignee-principal-type User `
      --role "Key Vault Secrets Officer" --scope $scope -o none
    if ($LASTEXITCODE -ne 0) {
      throw "Granting the role failed. You need Owner or User Access Administrator on resource group '$ResourceGroup'."
    }

    # An RBAC grant usually takes effect in under a minute. Wait for it before checking
    # whether the secrets exist: an error caused by missing permissions would look like
    # a missing secret and overwrite an existing value.
    $ready = $false
    foreach ($attempt in 1..12) {
      Start-Sleep -Seconds 10
      az keyvault secret list --vault-name $VaultName --maxresults 1 -o none 2>$null
      if ($LASTEXITCODE -eq 0) { $ready = $true; break }
      Write-Host "  waiting for the role to take effect ($attempt/12)..." -ForegroundColor Yellow
    }
    if (-not $ready) {
      throw "Still no access to the secrets in Key Vault '$VaultName' after granting the role."
    }
  }

  # One vault is shared by every environment, so the secrets are separated by an
  # environment suffix. The names must match the `keyVaultUrl` references in phase 2.
  $secretNames = @(
    "internal-auth-secret-$Environment",
    "llm-key-enc-key-$Environment",
    "api-key-pepper-$Environment"
  )

  # The existing names are read as a single listing instead of probing one secret at a
  # time. A failed probe cannot be told apart from a missing secret, and treating a
  # transient error as "missing" would write a fresh value over `llm-key-enc-key-<env>`,
  # after which the stored LLM keys no longer decrypt. A failing listing stops the run.
  $existing = @(az keyvault secret list --vault-name $VaultName --query "[].name" -o tsv | Where-Object { $_ })
  if ($LASTEXITCODE -ne 0) {
    throw "Could not list the secrets of Key Vault '$VaultName'. No secret was changed."
  }

  foreach ($name in $secretNames) {
    if ($existing -contains $name) {
      Write-Host "  $name already exists, value left unchanged." -ForegroundColor DarkGray
      continue
    }
    if ($ReportOnly) {
      Write-Host "  What if: would create $name." -ForegroundColor Yellow
      continue
    }

    az keyvault secret set --vault-name $VaultName --name $name --value ([guid]::NewGuid().ToString()) -o none
    if ($LASTEXITCODE -ne 0) {
      throw "Failed to set secret '$name' in vault '$VaultName'."
    }
    Write-Host "  $name created." -ForegroundColor Green
  }
}

# Phase 1 grants both application identities the 'Key Vault Secrets User' role on the
# vault, and phase 2 turns the container app secrets into Key Vault references that are
# resolved with those identities. A phase 2 that starts before the grants are in place
# leaves the apps unable to read their secrets, so they never become ready - easy to hit
# right after a first-time phase 1. This waits until both assignments are visible. It
# confirms the assignment exists, not that the data plane has caught up, so a short delay
# after this point is still possible.
function Wait-KeyVaultRoleAssignments {
  param(
    [Parameter(Mandatory = $true)][string]$ResourceGroup,
    [Parameter(Mandatory = $true)][string]$VaultName,
    [Parameter(Mandatory = $true)][string[]]$IdentityNames,
    [ValidateRange(1, 60)][int]$Attempts = 12
  )

  $scope = az keyvault show --name $VaultName --query id -o tsv
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($scope)) {
    throw "Could not read Key Vault '$VaultName'."
  }

  foreach ($identityName in $IdentityNames) {
    $principalId = az identity show --name $identityName --resource-group $ResourceGroup `
      --query principalId -o tsv 2>$null
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($principalId)) {
      throw "Managed identity '$identityName' not found in resource group '$ResourceGroup'. Run phase 1 first."
    }

    $granted = $false
    foreach ($attempt in 1..$Attempts) {
      $assignments = @(az role assignment list --assignee $principalId --scope $scope `
        --role 'Key Vault Secrets User' --query "[].id" -o tsv 2>$null | Where-Object { $_ })
      if ($assignments.Count -gt 0) { $granted = $true; break }
      if ($attempt -eq $Attempts) { break }
      Write-Host "  waiting for '$identityName' to be granted read access to $VaultName ($attempt/$Attempts)..." -ForegroundColor Yellow
      Start-Sleep -Seconds 10
    }
    if (-not $granted) {
      throw "Identity '$identityName' has no 'Key Vault Secrets User' role on vault '$VaultName'. Re-run phase 1."
    }
    Write-Host "  $identityName can read the secrets of $VaultName." -ForegroundColor DarkGray
  }
}

# Reads the client secret that Container Apps' built-in authentication keeps in the UI
# app's secret collection. Phase 2 writes that collection declaratively, so the value has
# to be read first and passed back in: otherwise the 'http-auth' sidecar loses its
# configuration, fails with CreateContainerConfigError and the new revision never becomes
# ready. Returns an empty string when there is nothing to preserve.
function Get-UiAuthClientSecret {
  param(
    [Parameter(Mandatory = $true)][string]$ResourceGroup,
    [Parameter(Mandatory = $true)][string]$Environment
  )

  $uiApp = "ostubot-uiapp-$Environment"
  $secretName = 'microsoft-provider-authentication-secret'

  # Only a confirmed "not found" means there is nothing to preserve. Any other failure
  # (throttling, network, permissions) must stop the run: deploying without the secret
  # would break login.
  $stderr = [System.Collections.Generic.List[string]]::new()
  az containerapp show --name $uiApp --resource-group $ResourceGroup -o none 2>&1 |
    ForEach-Object { if ($_ -is [System.Management.Automation.ErrorRecord]) { $stderr.Add("$_") } }
  if ($LASTEXITCODE -ne 0) {
    if ("$stderr" -match 'ResourceNotFound') {
      # First deployment of this environment: there is no app to read from yet.
      return ''
    }
    throw "Could not read $uiApp to preserve its authentication secret: $stderr"
  }

  # stdout carries only the secret; az warnings on stderr are kept apart from it.
  $stderr.Clear()
  $value = az containerapp secret show --name $uiApp --resource-group $ResourceGroup `
    --secret-name $secretName --query value -o tsv 2>&1 |
    ForEach-Object { if ($_ -is [System.Management.Automation.ErrorRecord]) { $stderr.Add("$_") } else { $_ } }
  if ($LASTEXITCODE -ne 0) {
    if ("$stderr" -match 'does not have a secret') {
      Write-Host "No '$secretName' on $uiApp; authentication is not configured yet." -ForegroundColor DarkGray
      return ''
    }
    throw "Could not read the authentication secret of ${uiApp}: $stderr"
  }
  $value = "$value".Trim()
  if (-not $value) {
    Write-Host "No '$secretName' on $uiApp; authentication is not configured yet." -ForegroundColor DarkGray
    return ''
  }

  Write-Host "Preserving the existing authentication secret of $uiApp." -ForegroundColor Green
  return $value
}

Push-Location $PSScriptRoot
try {
  $templateFile = Join-Path $PSScriptRoot 'ostubot.bicep'

  if (-not (Test-Path $templateFile)) { throw "Missing $templateFile" }

  $templateText = Get-Content $templateFile -Raw

  # Validate Env usage based on phase
  if ($RunPhase -eq '1') {
    # Phase 1 is shared infra only; Env must not be specified
    if ($PSBoundParameters.ContainsKey('Env') -and -not [string]::IsNullOrWhiteSpace($Env)) {
      throw "The -Env parameter must NOT be used when -RunPhase 1. Phase 1 is environment-agnostic. Run: .\deploy-ostubot-bicep.ps1 -RunPhase 1 [-ResourceGroup ...]"
    }
  }
  elseif ($RunPhase -eq '2') {
    # Phase 2 is env-specific; Env is required
    if ([string]::IsNullOrWhiteSpace($Env)) {
      throw "The -Env parameter is required when -RunPhase 2. Use: .\deploy-ostubot-bicep.ps1 -Env dev|test|prod -RunPhase 2"
    }
    # Normalize to lowercase (Azure resource names require lowercase)
    $Env = $Env.ToLower()
  }

  # Ensure the resource group exists before proceeding
  $rgExists = (az group exists --name $ResourceGroup).Trim().ToLower()
  if ($rgExists -ne 'true') {
    throw "Resource group '$ResourceGroup' not found. Create it first with: az group create -n $ResourceGroup -l SwedenCentral"
  }
  Write-Host "Resource group '$ResourceGroup' found." -ForegroundColor Green

  # Build parameter list: always pass runPhase; pass env only when it is meaningful (phase 2)
  $parameterArgs = @("runPhase=$RunPhase")
  if ($RunPhase -eq '1') {
    # Pass useExistingVnet for phase 1 (VNet management)
    $parameterArgs += "useExistingVnet=$($UseExistingVnet.ToString().ToLower())"
  }
  if ($RunPhase -eq '2') {
    $parameterArgs += "env=$Env"

    if ($UiAuthClientSecret) {
      Write-Host "Using the authentication secret given on the command line." -ForegroundColor Green
      $preservedAuthSecret = $UiAuthClientSecret
    }
    else {
      $preservedAuthSecret = Get-UiAuthClientSecret -ResourceGroup $ResourceGroup -Environment $Env
    }
    if ($preservedAuthSecret) {
      $parameterArgs += "uiAuthClientSecret=$preservedAuthSecret"
    }
  }
  if ($ContainerTag) {
    Write-Host "Overriding containerTag with '$ContainerTag'." -ForegroundColor Cyan
    $parameterArgs += "containerTag=$ContainerTag"
  }

  # 'oppilaitos' is only a placeholder: the prefix makes the globally unique names (ACR,
  # AI Foundry, PostgreSQL, Key Vault) the institution's own. The ACR and Key Vault names
  # only allow lowercase letters and digits, so a bad prefix would fail mid-deployment.
  $resourcePrefix = Get-EffectiveBicepParam -TemplateText $templateText -Name 'resourcePrefix' -Overrides $BicepParameters
  $prefixProblem = if ($resourcePrefix -eq 'oppilaitos') {
    "resourcePrefix is still the placeholder 'oppilaitos'. Set your own identifier in ostubot.bicep."
  } elseif ($resourcePrefix -and $resourcePrefix -cnotmatch '^[a-z0-9]{1,10}$') {
    "resourcePrefix '$resourcePrefix' is invalid: use at most 10 lowercase letters or digits."
  }
  if ($prefixProblem) {
    if (-not $WhatIfPreference) { throw $prefixProblem }
    Write-Host "What if: $prefixProblem A real run stops here." -ForegroundColor Yellow
  }

  foreach ($p in $BicepParameters) {
    if ($p -notmatch '^[A-Za-z][A-Za-z0-9]*=') {
      throw "Invalid -BicepParameters entry '$p'. Use the form 'name=value'."
    }
    $parameterArgs += $p
  }

  $dryRun = [bool]$WhatIfPreference
  if ($Mode -eq 'Complete' -and -not $dryRun) {
    throw "-Mode Complete would delete every resource of the resource group that phase #$RunPhase does not deploy, including the database. Run it with -WhatIf only."
  }
  if ($RunPhase -eq '2') {
    Write-Host "Checking that the container images are in the registry..." -ForegroundColor Cyan
    $missingImages = @(Get-MissingContainerImages -TemplateText $templateText -Overrides $parameterArgs)
    if ($missingImages.Count -gt 0) {
      $message = "Image(s) not found in the registry: $($missingImages -join ', '). Push them with push-to-acr.ps1 or set containerTag (-ContainerTag) to a pushed tag."
      if (-not $dryRun) { throw $message }
      Write-Host "  What if: $message A real run stops here." -ForegroundColor Yellow
    }
  }

  if (-not $dryRun -and -not $PSCmdlet.ShouldProcess($ResourceGroup, "Deploy phase #$RunPhase of ostubot.bicep")) {
    return
  }

  # The secrets must exist before phase 2, because the Container App secrets are Key
  # Vault references: a missing secret would fail the deployment. An empty keyVaultName
  # (in the template or in -BicepParameters) puts the values inline instead, and then
  # neither step applies. The template default '<resourcePrefix>ostubotkv' cannot be
  # evaluated here, so only an explicit name is used as is; otherwise the vault is
  # looked up from the resource group.
  if ($KeyVaultName) {
    $parameterArgs += "keyVaultName=$KeyVaultName"
  }
  $keyVaultParam = if ($KeyVaultName) { $KeyVaultName } else {
    Get-EffectiveBicepParam -TemplateText $templateText -Name 'keyVaultName' -Overrides $BicepParameters
  }
  if ($RunPhase -eq '2' -and $keyVaultParam) {
    $explicitVault = if ($keyVaultParam -notmatch '\$\{') { $keyVaultParam } else { $null }
    $vaultName = Resolve-KeyVaultName -ResourceGroup $ResourceGroup -VaultName $explicitVault
    Initialize-KeyVaultSecrets -ResourceGroup $ResourceGroup -Environment $Env -VaultName $vaultName -ReportOnly:$dryRun

    $identityNames = @(@(
      Get-EffectiveBicepParam -TemplateText $templateText -Name 'imagePullIdentityName' -Overrides $BicepParameters
      Get-EffectiveBicepParam -TemplateText $templateText -Name 'processingDbIdentityName' -Overrides $BicepParameters
    ) | Where-Object { $_ })
    if ($identityNames.Count -eq 0) {
      Write-Host "No identity names found in the template; skipping the Key Vault access check." -ForegroundColor Yellow
    }
    elseif ($dryRun) {
      try {
        Wait-KeyVaultRoleAssignments -ResourceGroup $ResourceGroup -VaultName $vaultName -IdentityNames $identityNames -Attempts 1
      }
      catch {
        Write-Host "  What if: $($_.Exception.Message)" -ForegroundColor Yellow
      }
    }
    else {
      Wait-KeyVaultRoleAssignments -ResourceGroup $ResourceGroup -VaultName $vaultName -IdentityNames $identityNames
    }
  }

  if ($dryRun) {
    Write-Host "Running what-if analysis for phase #$RunPhase (no changes will be made)..." -ForegroundColor Cyan
    az deployment group what-if `
      --resource-group $ResourceGroup `
      --template-file $templateFile `
      --mode $Mode `
      --parameters @parameterArgs
  }
  else {
    Write-Host "Deploying phase #$RunPhase in $Mode mode, please wait patiently (you can follow the progress from Azure Portal)..." -ForegroundColor Green
    az deployment group create `
      --resource-group $ResourceGroup `
      --template-file $templateFile `
      --mode $Mode `
      --parameters @parameterArgs
  }
  if ($LASTEXITCODE -ne 0) {
    throw "Deployment of phase #$RunPhase failed (az exited with code $LASTEXITCODE)."
  }
}
finally {
  Pop-Location
}


