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

// Resource prefix for unique DNS names (note: max lowercase 10 characters, no special characters !!!)
@maxLength(10)
param resourcePrefix string = 'oppilaitos'

// Container tag for image versions
param containerTag string = '081226'

// Asentajan tai organisaation julkinen IP-osoitealue, josta PostgreSQL:ään sallitaan
// ylläpitoyhteys. Tarvitaan tietokannan alustukseen (run-ostubot-sql.ps1). Tyhjä
// databaseIpStart = palomuurisääntöä ei luoda; tyhjä databaseIpEnd = vain alkuosoite.
param databaseIpStart string = ''
param databaseIpEnd string = ''

// --------------------------------------------------------------------------------------

// AAD auth values for UI app (replace with your own values or leave empty to disable auth)
param aadClientId string = ''

@allowed([ '1', '2' ])
param runPhase string = '1'

// Set to true when VNet already exists with subnets in use (e.g., by AKS)
// Set to false only for first-time deployment when VNet doesn't exist
param useExistingVnet bool = false

// shared params you want to centralize
param env string = 'test'
param location string = resourceGroup().location
param acrName string = '${resourcePrefix}ostubotacr'

// AI Foundry (phase 1 infra)
param aiFoundryName string = '${resourcePrefix}ostubot-ai-foundry'

// network
param vnetName string = 'ostubot-vnet'
param vnetAddressPrefix string = '10.0.0.0/16'
// infra subnet used for private endpoints (DB)
param infraSubnetName string = 'infra-subnet'
// IPv4 address range for DB/infra subnet; must not overlap the per-environment app subnets below
param infraSubnetIPv4AddressRange string = '10.0.0.0/23'
param appSubnetName string = 'app-subnet-${env}'
var appSubnetIPv4AddressRangeMap = {
  dev: '10.0.2.0/23'
  test: '10.0.4.0/23'
  prod: '10.0.6.0/23'
}
var appSubnetAddressPrefix = appSubnetIPv4AddressRangeMap[env]

param postgresServerName string = '${resourcePrefix}ostubot-database'
param postgresAdmin string = 'pgadmin'
param pgHost string = '${postgresServerName}.postgres.database.azure.com'
param pgPort int = 5432
param pgDatabase string = 'ostubot-${env}'
@minLength(1)
param pgAppUser string = 'ostubot-appuser-${env}'
@secure()
param pgAppPw string = ''
@minLength(1)
param pgMigrateUser string = 'ostubot-migrationuser-${env}'
@secure()
param pgMigratePw string = ''
param pgSslMode string = 'require'

// Enable/disable interview storage (plan, history, report) in the database
param storeInterviews string = 'true'

// Hide the OpenAI API key from the admin UI (key is never sent to the browser,
// not even in edit mode). Defaults to 'true' for shared-admin environments.
param openaiHideApiKey string = 'true'

// Sisäinen jaettu salaisuus UIApp -> ProcessingApp -kutsuille.
// ProcessingApp:n sisäinen ingress on `external: false`, mutta se on tavoitettavissa
// koko Container Apps -ympäristöstä; tämä jaettu salaisuus estää muiden ympäristön
// kuormien suorat kutsut sisäiseen API:in (puolustus syvyydessä).
//
// `newGuid()` generoi UNIIKIN arvon JOKA deployauksessa suoraan ARM:ssa: arvoa ei
// kovakoodata repoon (avoin lähdekoodi) eikä sitä tarvitse asettaa käsin. Molemmat
// appit deployataan samassa phase2-ajossa, joten ne saavat saman arvon.
// HUOM: arvo rotatoituu joka infra-deployllä (molemmat appit saavat uuden revision);
// deployn rollout-ikkunassa voi olla hetkellinen vanha/uusi-epäsuhta. Tyhjä arvo =
// ominaisuus pois päältä (paikallinen docker / kehitys ei vaadi salaisuutta).
@secure()
param internalAuthSecret string = newGuid()

// LLM-API-avaimen levossa-salauksen avain (`llm_asetukset.api_key`, AES-256-GCM).
// Arvon on PYSYTTÄVÄ SAMANA deployauksesta toiseen: jos se vaihtuu, aiemmin
// tallennetut avaimet eivät enää aukea. Tyhjä = salaus pois.
@secure()
param llmKeyEncKey string = newGuid()

// Raportointirajapinnan API-avainten hash-pepper.
// Sama vakausvaatimus kuin `llmKeyEncKey`:llä: jos pepper vaihtuu, kaikki
// olemassa olevat API-avaimet lakkaavat kelpaamasta.
@secure()
param apiKeyPepper string = newGuid()

// Container Appsin sisäänrakennetun autentikoinnin asiakassalaisuus. Ei oletusarvoa:
// arvon omistaa Azure (auth otetaan käyttöön erikseen), ja `deploy-ostubot-bicep.ps1`
// lukee sen UIAppista ja välittää tähän, jottei phase2 pyyhi sitä secret-listaa
// kirjoittaessaan.
@secure()
param uiAuthClientSecret string = ''

// Key Vault salaisuuksien vakaalle säilytykselle: phase2 viittaa salaisuuksiin
// `keyVaultUrl`-viitteinä, jolloin yllä olevat `newGuid()`-oletukset jäävät käyttämättä
// eivätkä arvot rotatoidu infra-deployllä. Lukuroolit myöntää phase1, ja puuttuvat
// salaisuudet luo `deploy-ostubot-bicep.ps1` ennen phase2-deployta.
// YKSI vault kaikille ympäristöille (phase1 on env-agnostinen); ympäristöt erotetaan
// salaisuuksien nimipäätteellä (`internal-auth-secret-<env>`).
// Tyhjä nimi = inline-secretit Key Vaultin sijaan (paikallinen dev).
param keyVaultName string = '${resourcePrefix}ostubotkv'

// Kehittäjän apuvälineiden ominaisuusliput (AJONAIKAISET Container App
// -ympäristömuuttujat). Sama image toimii kaikissa ympäristöissä; lipun voi
// vaihtaa pelkällä infra-deployllä ilman uutta imagea. Oletuksena päällä vain
// dev-ympäristössä (test/prod pois), mutta jokaisen voi yliajaa deploy-parametrilla.
param helperShowStudentProfiles string = (env == 'dev') ? 'true' : 'false'
param helperShowReplySuggestions string = (env == 'dev') ? 'true' : 'false'
param helperShowAnswerAnalysis string = (env == 'dev') ? 'true' : 'false'
param helperAllowRegenerateReport string = (env == 'dev') ? 'true' : 'false'
param helperShowRelatedLabel string = (env == 'dev') ? 'true' : 'false'
param helperShowOpintopolkuFixtures string = (env == 'dev') ? 'true' : 'false'
param helperShowTutkinnotTools string = (env == 'dev') ? 'true' : 'false'
param helperShowTutkinnotDiffFixtures string = (env == 'dev') ? 'true' : 'false'

// apps
param caeName string = 'ostubot-containerenv-${env}'
param logAnalyticsName string = 'ostubot-loganalytics-${env}'
// Jaettujen resurssien (ACR, PostgreSQL) diagnostiikka menee omaan työtilaansa, koska
// ne eivät kuulu millekään yksittäiselle ympäristölle. Luodaan phase1:ssä.
param sharedLogAnalyticsName string = 'ostubot-loganalytics-jaettu'
param createLogAnalytics bool = true
param processingAppName string = 'ostubot-processingapp-${env}'
param uiAppName string = 'ostubot-uiapp-${env}'
param processingImage string = '${acrName}.azurecr.io/ostubot-processingapp:${containerTag}'
param uiImage string = '${acrName}.azurecr.io/ostubot-uiapp:${containerTag}'

// container resources
param cpuCores string = '0.5'
param memory string = '1Gi'

// AAD tenant ID
param aadTenantId string = tenant().tenantId

// Identity names (centralized)
param imagePullIdentityName string = 'ostubot-uai-acr-pull'
param processingDbIdentityName string = 'ostubot-uai-processing-db'


module phase1 './bicep/ostubot_phase1.bicep' = if (runPhase == '1') {
  name: 'phase1'
  params: {
    location: location
    vnetName: vnetName
    vnetAddressPrefix: vnetAddressPrefix
    infraSubnetName: infraSubnetName
    infraSubnetIPv4AddressRange: infraSubnetIPv4AddressRange
    useExistingVnet: useExistingVnet
    // App subnets are created in phase2 per environment
    acrName: acrName
    aiFoundryName: aiFoundryName
    imagePullIdentityName: imagePullIdentityName
    processingDbIdentityName: processingDbIdentityName
    postgresServerName: postgresServerName
    postgresAdmin: postgresAdmin
    databaseIpStart: databaseIpStart
    databaseIpEnd: databaseIpEnd
    keyVaultName: keyVaultName
    sharedLogAnalyticsName: sharedLogAnalyticsName
  }
}

module phase2 './bicep/ostubot_phase2.bicep' = if (runPhase == '2') {
  name: 'phase2'
  params: {
    env: env
    location: location
    vnetName: vnetName
    appSubnetName: appSubnetName
    appSubnetAddressPrefix: appSubnetAddressPrefix
    acrName: acrName
    imagePullIdentityName: imagePullIdentityName
    processingDbIdentityName: processingDbIdentityName
    caeName: caeName
    logAnalyticsName: logAnalyticsName
    createLogAnalytics: createLogAnalytics
    processingAppName: processingAppName
    uiAppName: uiAppName
    processingImage: processingImage
    uiImage: uiImage
    aadClientId: aadClientId
    aadTenantId: aadTenantId
    cpuCores: cpuCores
    memory: memory
    pgHost: pgHost
    pgPort: pgPort
    pgDatabase: pgDatabase
    pgAppUser: pgAppUser
    pgAppPw: pgAppPw
    pgMigrateUser: pgMigrateUser
    pgMigratePw: pgMigratePw
    pgSslMode: pgSslMode
    storeInterviews: storeInterviews
    aiFoundryName: aiFoundryName
    openaiHideApiKey: openaiHideApiKey
    internalAuthSecret: internalAuthSecret
    llmKeyEncKey: llmKeyEncKey
    apiKeyPepper: apiKeyPepper
    uiAuthClientSecret: uiAuthClientSecret
    keyVaultName: keyVaultName
    helperShowStudentProfiles: helperShowStudentProfiles
    helperShowReplySuggestions: helperShowReplySuggestions
    helperShowAnswerAnalysis: helperShowAnswerAnalysis
    helperAllowRegenerateReport: helperAllowRegenerateReport
    helperShowRelatedLabel: helperShowRelatedLabel
    helperShowOpintopolkuFixtures: helperShowOpintopolkuFixtures
    helperShowTutkinnotTools: helperShowTutkinnotTools
    helperShowTutkinnotDiffFixtures: helperShowTutkinnotDiffFixtures
  }
}
