// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2025-2026 Atostek Oy
//
// This file is part of Aimo.
//
// Aimo is free software: you can redistribute it and/or modify
// it under the terms of the GNU Lesser General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// Aimo is distributed in the hope that it will be useful, but
// WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
// Lesser General Public License for more details.
//
// You should have received a copy of the GNU Lesser General Public
// License along with Aimo. If not, see
// <https://www.gnu.org/licenses/>.

param location string
param vnetName string
param vnetAddressPrefix string
param infraSubnetName string
param infraSubnetIPv4AddressRange string
// App subnets are now created in phase2 per environment
param acrName string

// Log Analytics -työtila jaettujen resurssien (ACR, PostgreSQL) diagnostiikalle.
// Erillinen ympäristökohtaisista työtiloista tarkoituksella: jaetulla resurssilla voi
// olla vain yksi diagnostiikka-asetus samalla nimellä, joten phase2:sta ohjattuna
// viimeksi asennettu ympäristö kaappasi lokit aina omaan työtilaansa.
param sharedLogAnalyticsName string

// Azure AI Foundry (Cognitive Services AIServices account for OpenAI)
// Nimi annetaan aina juuresta (`ostubot.bicep`), jotta se sisältää
// oppilaitoskohtaisen etuliitteen: endpoint on globaalisti uniikki.
param aiFoundryName string
param aiFoundrySkuName string = 'S0'
param aiFoundryTags object = {}

param imagePullIdentityName string
param processingDbIdentityName string

// Key Vault salaisuuksien vakaalle säilytykselle. YKSI jaettu vault kaikille
// ympäristöille, mikä sopii phase1:n env-agnostiseen malliin: ympäristöt erotetaan
// salaisuuksien nimipäätteellä (`internal-auth-secret-<env>`), jolloin arvot eivät
// vuoda ympäristöstä toiseen. Vault on RBAC-pohjainen: lukuroolit myönnetään
// alempana, mutta salaisuuksien ARVOT asettaa `deploy-ostubot-bicep.ps1`.
// Nimi annetaan aina juuresta (`ostubot.bicep`) oppilaitoskohtaisena, kuten muillakin
// globaalisti uniikeilla nimillä (ACR, AI Foundry, PostgreSQL). Tyhjä = ei vaulttia.
param keyVaultName string

param postgresServerName string
param postgresAdmin string

param databaseIpStart string
param databaseIpEnd string

// Parameter to control whether to create or reference existing VNet
// Set to false for first-time deployment, true when VNet already exists with subnets in use
param useExistingVnet bool = false

// Reference existing VNet (when subnets are already in use by other services like AKS)
resource vnetExisting 'Microsoft.Network/virtualNetworks@2025-07-01' existing = if (useExistingVnet) {
  name: vnetName
}

// Create new VNet only on first deployment
resource vnetNew 'Microsoft.Network/virtualNetworks@2025-07-01' = if (!useExistingVnet) {
  name: vnetName
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        vnetAddressPrefix
      ]
    }
  }
}

// Unified reference for downstream resources
var vnetId = useExistingVnet ? vnetExisting.id : vnetNew.id

// Create or update the infra subnet for existing VNet
resource infraSubnetExisting 'Microsoft.Network/virtualNetworks/subnets@2025-07-01' = if (useExistingVnet) {
  name: infraSubnetName
  parent: vnetExisting
  properties: {
    addressPrefix: infraSubnetIPv4AddressRange
    // Disable network policies to allow private endpoints in this subnet
    privateEndpointNetworkPolicies: 'Disabled'
  }
}

// Create infra subnet for new VNet
resource infraSubnetNew 'Microsoft.Network/virtualNetworks/subnets@2025-07-01' = if (!useExistingVnet) {
  name: infraSubnetName
  parent: vnetNew
  properties: {
    addressPrefix: infraSubnetIPv4AddressRange
    // Disable network policies to allow private endpoints in this subnet
    privateEndpointNetworkPolicies: 'Disabled'
  }
}

// Unified reference for downstream resources
var infraSubnetId = useExistingVnet ? infraSubnetExisting.id : infraSubnetNew.id

// App subnets are created in phase2 per environment to avoid conflicts with in-use subnets

// Azure Container Registry (vain RBAC, Basic SKU)
resource acr 'Microsoft.ContainerRegistry/registries@2025-11-01' = {
  name: acrName
  location: location
  sku: {
    name: 'Basic'
  }
  properties: {
    adminUserEnabled: false
    publicNetworkAccess: 'Enabled'
    // Asetettava eksplisiittisesti: ABAC-repositoriooikeudet muuttaisivat image-pullin
    // oikeustarkistusta, ja pull tapahtuu managed identityn AcrPull-roolilla.
    roleAssignmentMode: 'LegacyRegistryPermissions'
  }
}

// Azure AI Foundry ‑tili (AIServices), käytetään OpenAI/AI Foundry ‑integraatioon
resource aiFoundryAccount 'Microsoft.CognitiveServices/accounts@2026-05-01' = {
  name: aiFoundryName
  location: location
  tags: aiFoundryTags
  kind: 'AIServices'
  properties: {
    customSubDomainName: aiFoundryName
    // Tili toimii Foundry-tilinä ja sillä on lapsiprojekti `ostubot`; ilman tätä
    // projektinhallinta voisi nollautua deployssa.
    allowProjectManagement: true
    publicNetworkAccess: 'Enabled'
    networkAcls: {
      defaultAction: 'Allow'
    }
    disableLocalAuth: false
  }
  sku: {
    name: aiFoundrySkuName
  }
  identity: {
    type: 'SystemAssigned'
  }
}

// User-assigned managed identity for pulling images from ACR
resource imagePullIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: imagePullIdentityName
  location: location
}

// User-assigned managed identity for database access (Entra ID -> PostgreSQL)
resource processingDbIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: processingDbIdentityName
  location: location
}

// Key Vault salaisuuksille (yksi jaettu vault). RBAC-pohjainen; salaisuuksien
// ARVOT asettaa `deploy-ostubot-bicep.ps1` (vain jos puuttuvat), koska ARM:n
// `newGuid()` arpoisi uuden arvon joka deployssa.
resource llmKeyVault 'Microsoft.KeyVault/vaults@2026-02-01' = if (keyVaultName != '') {
  name: keyVaultName
  location: location
  properties: {
    sku: {
      family: 'A'
      name: 'standard'
    }
    tenantId: tenant().tenantId
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 90
    publicNetworkAccess: 'Enabled'
  }
}

// "Key Vault Secrets User" molemmille sovellusidentiteeteille: ProcessingApp lukee
// kaikki kolme salaisuutta, UIApp vain `internal-auth-secret-<env>`. Identiteetit ovat
// yhteiset kaikille ympäristöille, joten myönnöt tehdään kerran vaultin laajuudessa.
// Assignmentin nimi johdetaan deterministisesti `guid()`:lla, joten uudelleenajo on
// no-op (sama kuvio kuin phase2:n AcrPull-myönnössä).
var keyVaultSecretsUserRoleId = subscriptionResourceId(
  'Microsoft.Authorization/roleDefinitions',
  '4633458b-17de-408a-b874-0445c86b69e6'
)

resource keyVaultSecretsUserProcessing 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (keyVaultName != '') {
  scope: llmKeyVault
  // Ehto `keyVaultName != ''` takaa, että vault on olemassa tässä haarassa.
  #disable-next-line BCP318
  name: guid(llmKeyVault.id, processingDbIdentity.id, 'kv-secrets-user')
  properties: {
    roleDefinitionId: keyVaultSecretsUserRoleId
    principalId: processingDbIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource keyVaultSecretsUserUi 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (keyVaultName != '') {
  scope: llmKeyVault
  #disable-next-line BCP318
  name: guid(llmKeyVault.id, imagePullIdentity.id, 'kv-secrets-user')
  properties: {
    roleDefinitionId: keyVaultSecretsUserRoleId
    principalId: imagePullIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// PostgreSQL Flexible -palvelin (edullisin: Burstable B1ms, ei HA:ta, minimi tallennus)
resource postgresPublic 'Microsoft.DBforPostgreSQL/flexibleServers@2025-08-01' = {
  name: postgresServerName
  location: location
  sku: {
    name: 'Standard_B1ms'
    tier: 'Burstable'
  }
  properties: {
    administratorLogin: postgresAdmin
    authConfig: {
      activeDirectoryAuth: 'Enabled'
      passwordAuth: 'Disabled'
      tenantId: tenant().tenantId
    }
    version: '17'
    // Julkinen pääsy tarvitaan `corp-ip`-palomuurisäännön kautta tulevalle
    // ylläpitoyhteydelle; appit käyttävät private endpointia.
    network: {
      publicNetworkAccess: 'Enabled'
    }
    storage: {
      storageSizeGB: 32
    }
    highAvailability: {
      mode: 'Disabled'
    }
    backup: {
      backupRetentionDays: 7
      geoRedundantBackup: 'Disabled'
    }
  }
}

// Valinnainen palomuurisääntö organisaation IP-osoitealueelle, kun julkinen pääsy on käytössä
// Pelkkä alkuosoite sallii yhden osoitteen.
resource corpIpRule 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2025-08-01' = if (!empty(databaseIpStart)) {
  name: 'corp-ip'
  parent: postgresPublic
  properties: {
    startIpAddress: databaseIpStart
    endIpAddress: empty(databaseIpEnd) ? databaseIpStart : databaseIpEnd
  }
}

// Private DNS zone for PostgreSQL Private Endpoint
resource pgPrivDns 'Microsoft.Network/privateDnsZones@2024-06-01' = {
  name: 'privatelink.postgres.database.azure.com'
  location: 'global'
}

// Link the Private DNS zone to the VNet for name resolution
resource pgPrivDnsLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2024-06-01' = {
  name: '${vnetName}-link'
  parent: pgPrivDns
  location: 'global'
  properties: {
    virtualNetwork: {
      id: vnetId
    }
    registrationEnabled: false
  }
}

// Private Endpoint for PostgreSQL in the db subnet
resource pgPrivateEndpoint 'Microsoft.Network/privateEndpoints@2025-07-01' = {
  name: '${postgresServerName}-pe'
  location: location
  properties: {
    subnet: {
      id: infraSubnetId
    }
    privateLinkServiceConnections: [
      {
        name: '${postgresServerName}-plsc'
        properties: {
          privateLinkServiceId: postgresPublic.id
          groupIds: [
            'postgresqlServer'
          ]
          requestMessage: 'enable private endpoint'
        }
      }
    ]
  }
}

// DNS zone group to auto-manage A record in the PostgreSQL private DNS zone
resource pgPeDnsZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2025-07-01' = {
  name: 'default'
  parent: pgPrivateEndpoint
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'pg-dns'
        properties: {
          privateDnsZoneId: pgPrivDns.id
        }
      }
    ]
  }
}

// Jaettujen resurssien Log Analytics -työtila ja diagnostiikka. Retentio on sama 30
// päivää kuin ympäristökohtaisissa työtiloissa.
resource sharedLogAnalytics 'Microsoft.OperationalInsights/workspaces@2025-07-01' = {
  name: sharedLogAnalyticsName
  location: location
  properties: {
    retentionInDays: 30
    features: {
      enableLogAccessUsingOnlyResourcePermissions: true
    }
  }
}

// Diagnostiikka-asetukset jäävät preview-versioon tarkoituksella: uusin vakaa versio on
// 2016-09-01, josta puuttuu mm. `categoryGroup`. Tämä on ainoa preview-API, jota malli
// vielä käyttää.
resource acrDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'acr-to-la'
  scope: acr
  properties: {
    workspaceId: sharedLogAnalytics.id
    logs: [
      {
        category: 'ContainerRegistryRepositoryEvents'
        enabled: true
      }
      {
        category: 'ContainerRegistryLoginEvents'
        enabled: true
      }
    ]
    metrics: [
      {
        category: 'AllMetrics'
        enabled: true
      }
    ]
  }
}

resource postgresDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'postgres-to-la'
  scope: postgresPublic
  properties: {
    workspaceId: sharedLogAnalytics.id
    logs: [
      {
        category: 'PostgreSQLLogs'
        enabled: true
      }
      {
        category: 'PostgreSQLFlexSessions'
        enabled: true
      }
      {
        category: 'PostgreSQLFlexQueryStoreRuntime'
        enabled: true
      }
      {
        category: 'PostgreSQLFlexQueryStoreWaitStats'
        enabled: true
      }
      {
        category: 'PostgreSQLFlexTableStats'
        enabled: true
      }
      {
        category: 'PostgreSQLFlexDatabaseXacts'
        enabled: true
      }
    ]
    metrics: [
      {
        category: 'AllMetrics'
        enabled: true
      }
    ]
  }
}

output acrLoginServer string = acr.properties.loginServer
output vnetIdOutput string = vnetId
output infraSubnetIdOutput string = infraSubnetId
output imagePullIdentityId string = imagePullIdentity.id
output processingDbIdentityId string = processingDbIdentity.id
output processingDbIdentityClientId string = processingDbIdentity.properties.clientId
output processingDbIdentityPrincipalId string = processingDbIdentity.properties.principalId
output aiFoundryAccountName string = aiFoundryAccount.name
