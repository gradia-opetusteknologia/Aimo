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
param appSubnetName string
param appSubnetAddressPrefix string

// ACR details for image pulls
param acrName string

resource acr 'Microsoft.ContainerRegistry/registries@2025-11-01' existing = {
  name: acrName
}
var acrLoginServer = '${acrName}.azurecr.io'

// Reference existing VNet (created in phase 1)
resource vnet 'Microsoft.Network/virtualNetworks@2025-07-01' existing = {
  name: vnetName
}

// Create the app subnet for the current environment
resource appSubnet 'Microsoft.Network/virtualNetworks/subnets@2025-07-01' = {
  name: appSubnetName
  parent: vnet
  properties: {
    addressPrefix: appSubnetAddressPrefix
    // Disable network policies (consistent with existing subnet settings)
    privateEndpointNetworkPolicies: 'Disabled'
    // Workload profiles (v2) -ympäristö vaatii aliverkon delegoinnin. Vanha
    // consumption-only (v1) vaati päinvastaista (ei delegointia mihinkään), mutta
    // v2 on nykyään oletus omaa VNetiä käyttäville ympäristöille, joten v1:tä ei
    // voi enää luoda. Ilman delegointia luonti kaatuu virheeseen
    // ManagedEnvironmentSubnetDelegationError.
    delegations: [
      {
        name: 'Microsoft.App.environments'
        properties: {
          serviceName: 'Microsoft.App/environments'
        }
      }
    ]
  }
}

param caeName string
param logAnalyticsName string
param createLogAnalytics bool
param processingAppName string
param uiAppName string
param processingImage string
param uiImage string

// Hallintapaneelin julkinen URL-prefiksi. AJONAIKAINEN: kytketään
// kiinteään kanoniseen reittiin ("/hallinta") sovelluksen router-rewritella, joten
// tämän voi vaihtaa ilman uutta imagea. Tyhjä = sovellus käyttää oletusta
// ("hallinta"). Sallitut: [a-z0-9-], pituus 3–32, ei ala/pääty yhdysmerkkiin.
param adminPathPrefix string = ''

// Identity names (passed from root)
param imagePullIdentityName string
param processingDbIdentityName string

// Azure AD authentication for UI app
param aadClientId string
param aadTenantId string

// No auth if aadClientId is empty. When provided, enable AAD auth with the given registration.

param cpuCores string

param memory string

// --- New DB env parameters for ProcessingApp (node-postgres) ---
param pgHost string
param pgPort int = 5432
param pgDatabase string
@minLength(1)
param pgAppUser string
@secure()
param pgAppPw string = ''

// Migrations can use a separate credential (optional; falls back to app user in code)
@minLength(1)
param pgMigrateUser string
@secure()
param pgMigratePw string = ''

// SSL mode (e.g., 'require' or set empty to disable)
param pgSslMode string = 'require'

// Enable/disable interview storage (plan, history, report) in the database
param storeInterviews string

// Hide the OpenAI API key from the admin UI (key is never sent to the browser,
// not even in edit mode). Defaults to 'true' for shared-admin environments.
param openaiHideApiKey string = 'true'

// Azure AI Foundry (phase 1). customSubDomainName = aiFoundryName, joten
// OpenAI v1 -osoite on ennustettava ilman existing-viitettä (2026-05-01:llä
// ei ole vielä Bicep-tyyppejä). Injektoidaan OPENAI_ENDPOINT-enviksi, jotta
// ProcessingApp voi siementää/korjata llm_asetukset.endpoint-kentän.
param aiFoundryName string
var openaiEndpoint = 'https://${aiFoundryName}.cognitiveservices.azure.com/openai/v1/'

// Sisäinen jaettu salaisuus UIApp -> ProcessingApp -kutsuille. Annetaan juuresta
// (oletus `newGuid()`). Tyhjä = ominaisuus pois päältä.
@secure()
param internalAuthSecret string = ''

// LLM-API-avaimen levossa-salauksen avain. Annetaan juuresta (oletus `newGuid()`)
// tai luetaan Key Vaultista, kun `keyVaultName` on annettu. Tyhjä = salaus pois
// (avain selkona). Vakaa arvo (sama deployauksesta toiseen) saadaan Key
// Vaultista; `newGuid()`-oletus on dev/test-varakeino (ks. ostubot.bicep).
@secure()
param llmKeyEncKey string = ''

// Raportointirajapinnan API-avainten hashauksen "pepper".
// Annetaan juuresta (oletus `newGuid()`) tai luetaan Key Vaultista, kun
// `keyVaultName` on annettu. Tyhjä = ei pepperiä (vain paikallinen kehitys).
// Vakaa arvo saadaan Key Vaultista; jos pepper vaihtuu, olemassa olevat avaimet
// lakkaavat kelpaamasta, joten tuotannossa se pidetään Key Vaultissa.
@secure()
param apiKeyPepper string = ''

// Container Appsin sisäänrakennetun autentikoinnin käyttämä Entra-sovelluksen
// asiakassalaisuus. Deploy-skripti lukee nykyisen arvon UIAppista ja välittää sen
// takaisin, jotta salaisuus säilyy asennuksen yli. Tyhjä = autentikointia ei ole vielä
// otettu käyttöön, jolloin salaisuutta ei myöskään luoda.
@secure()
param uiAuthClientSecret string = ''

// Key Vault salaisuuksien vakaalle säilytykselle. Kun nimi annetaan, salaisuudet
// luetaan Key Vaultista `keyVaultUrl`-viitteinä inline-arvojen sijaan.
param keyVaultName string = ''

// Ympäristön nimi. Käytetään VAIN Key Vaultin salaisuusnimien päätteenä: vault on
// jaettu kaikkien ympäristöjen kesken, joten pääte pitää arvot erillään
// (`internal-auth-secret-<env>`). Muut ympäristökohtaiset nimet tulevat valmiina
// juuresta. Container App -secretien paikalliset nimet ovat päätteettömiä, joten
// `secretRef`-viittaukset pysyvät ympäristöstä riippumatta samoina.
param env string

// Kehittäjän apuvälineiden ominaisuusliput (AJONAIKAISET). Asetetaan Container App
// -ympäristömuuttujina, joten sama image toimii kaikissa ympäristöissä; lipun voi
// vaihtaa pelkällä infra-deployllä ilman uutta imagea. Arvot ('true'/'false')
// tulevat juuresta (ks. ostubot.bicep), oletuksena päällä vain devissä.
//   - HELPER_SHOW_* / HELPER_ALLOW_* → UIApp (luetaan SSR:ssä, injektoidaan clientille)
//   - HELPER_SHOW_OPINTOPOLKU_FIXTURES → myös ProcessingApp (fixture-syötteen salliminen)
param helperShowStudentProfiles string = 'false'
param helperShowReplySuggestions string = 'false'
param helperShowAnswerAnalysis string = 'false'
param helperAllowRegenerateReport string = 'false'
param helperShowRelatedLabel string = 'false'
param helperShowOpintopolkuFixtures string = 'false'
param helperShowTutkinnotTools string = 'false'
param helperShowTutkinnotDiffFixtures string = 'false'

// Log Analytics -työtila (uusi tai olemassa oleva nimen perusteella)
resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2025-07-01' = if (createLogAnalytics) {
  name: logAnalyticsName
  location: location
  properties: {
    retentionInDays: 30
    features: {
      enableLogAccessUsingOnlyResourcePermissions: true
    }
  }
}

var logAnalyticsId = createLogAnalytics
  ? logAnalytics.id
  : resourceId('Microsoft.OperationalInsights/workspaces', logAnalyticsName)

// User-assigned managed identity for pulling images from ACR (existing from phase 1)
resource imagePullIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' existing = {
  name: imagePullIdentityName
}

// User-assigned managed identity for database access (existing from phase 1)
resource processingDbIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' existing = {
  name: processingDbIdentityName
}

// Key Vault LLM-salausavaimelle (luotu phase1:ssä), kun nimi on annettu.
resource llmKeyVault 'Microsoft.KeyVault/vaults@2026-02-01' existing = if (keyVaultName != '') {
  name: keyVaultName
}

// ProcessingApp:n `llm-key-enc-key` Container App -secret: Key Vault -viite kun
// `keyVaultName` annettu (vakaa), muutoin inline-arvo `llmKeyEncKey`:stä, muutoin
// tyhjä (salaus pois). Vastaava `LLM_KEY_ENC_KEY`-env lisätään, kun jompikumpi on.
var llmKeyEncConfigured = keyVaultName != '' || !empty(llmKeyEncKey)
var llmKeyEncSecret = keyVaultName != ''
  ? [
      {
        name: 'llm-key-enc-key'
        // Ternaarin `keyVaultName != ''` takaa, että vault on olemassa tässä haarassa.
        #disable-next-line BCP318
        keyVaultUrl: '${llmKeyVault.properties.vaultUri}secrets/llm-key-enc-key-${env}'
        identity: processingDbIdentity.id
      }
    ]
  : (empty(llmKeyEncKey)
      ? []
      : [
          {
            name: 'llm-key-enc-key'
            value: llmKeyEncKey
          }
        ])

// ProcessingApp:n `api-key-pepper` Container App -secret: Key Vault -viite kun
// `keyVaultName` annettu (vakaa), muutoin inline-arvo `apiKeyPepper`:stä, muutoin
// tyhjä. Vastaava `AIMO_API_KEY_PEPPER`-env lisätään, kun jompikumpi on.
var apiKeyPepperConfigured = keyVaultName != '' || !empty(apiKeyPepper)
var apiKeyPepperSecret = keyVaultName != ''
  ? [
      {
        name: 'api-key-pepper'
        // Ternaarin `keyVaultName != ''` takaa, että vault on olemassa tässä haarassa.
        #disable-next-line BCP318
        keyVaultUrl: '${llmKeyVault.properties.vaultUri}secrets/api-key-pepper-${env}'
        identity: processingDbIdentity.id
      }
    ]
  : (empty(apiKeyPepper)
      ? []
      : [
          {
            name: 'api-key-pepper'
            value: apiKeyPepper
          }
        ])

// `internal-auth-secret`: Key Vault -viite kun `keyVaultName` annettu, muutoin
// inline-arvo. KV:stä luettuna molemmat appit saavat saman arvon riippumatta
// deployn järjestyksestä. Kumpikin app käyttää omaa identiteettiään KV-viitteessä.
var internalAuthConfigured = keyVaultName != '' || !empty(internalAuthSecret)
var internalAuthSecretProc = keyVaultName != ''
  ? [
      {
        name: 'internal-auth-secret'
        #disable-next-line BCP318
        keyVaultUrl: '${llmKeyVault.properties.vaultUri}secrets/internal-auth-secret-${env}'
        identity: processingDbIdentity.id
      }
    ]
  : (empty(internalAuthSecret)
      ? []
      : [
          {
            name: 'internal-auth-secret'
            value: internalAuthSecret
          }
        ])
var internalAuthSecretUi = keyVaultName != ''
  ? [
      {
        name: 'internal-auth-secret'
        #disable-next-line BCP318
        keyVaultUrl: '${llmKeyVault.properties.vaultUri}secrets/internal-auth-secret-${env}'
        identity: imagePullIdentity.id
      }
    ]
  : (empty(internalAuthSecret)
      ? []
      : [
          {
            name: 'internal-auth-secret'
            value: internalAuthSecret
          }
        ])

// Container Appsin sisäänrakennettu autentikointi säilyttää Entra-sovelluksen
// asiakassalaisuuden UIAppin secret-listassa. Lista kirjoitetaan tässä kokonaan, joten
// ilman tätä salaisuus katoaisi jokaisessa asennuksessa ja `http-auth`-sivuvaunu jäisi
// tilaan CreateContainerConfigError – uusi revisio ei nousisi lainkaan.
var uiAuthSecret = empty(uiAuthClientSecret)
  ? []
  : [
      {
        name: 'microsoft-provider-authentication-secret'
        value: uiAuthClientSecret
      }
    ]

// Assign AcrPull role on ACR to the identity
resource acrPullAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: acr
  name: guid(acr.id, imagePullIdentity.id, 'acrpull')
  properties: {
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      '7f951dda-4ed3-4680-a7ca-43fe172d538d'
    )
    principalId: imagePullIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// Container Apps -ympäristö VNetissä
resource managedEnv 'Microsoft.App/managedEnvironments@2026-01-01' = {
  name: caeName
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: reference(logAnalyticsId, '2025-07-01', 'Full').properties.customerId
        sharedKey: listKeys(logAnalyticsId, '2025-07-01').primarySharedKey
      }
    }
    vnetConfiguration: {
      infrastructureSubnetId: appSubnet.id
      internal: false
    }
    // Ympäristötyyppi kirjataan eksplisiittisesti, jottei se riipu Azuren
    // oletuksesta. Consumption-profiili laskuttaa samalla kulutusmallilla kuin
    // vanha consumption-only -ympäristö.
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

// ProcessingApp – sisäinen HTTP-ingress Container Apps -ympäristöstä (vain ympäristön sisällä)
resource processingApp 'Microsoft.App/containerApps@2026-01-01' = {
  name: processingAppName
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${imagePullIdentity.id}': {}
      '${processingDbIdentity.id}': {}
    }
  }
  properties: {
    managedEnvironmentId: managedEnv.id
    // Työkuormaprofiili kirjataan eksplisiittisesti, koska ympäristö on workload
    // profiles (v2) -tyyppinen. Ilman tätä profiili jää Azuren oletuksen varaan.
    workloadProfileName: 'Consumption'
    configuration: {
      // Container App -secretit: sisäinen jaettu salaisuus ja LLM-avaimen
      // salausavain. Kumpikin lisätään vain jos arvo on annettu.
      secrets: concat(internalAuthSecretProc, llmKeyEncSecret, apiKeyPepperSecret)
      ingress: {
        external: false
        targetPort: 8080
        transport: 'auto'
        allowInsecure: true
      }
      registries: [
        {
          server: acrLoginServer
          identity: imagePullIdentity.id
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'app'
          image: processingImage
          resources: {
            cpu: any(cpuCores)
            memory: memory
          }
          env: union([
            {
              name: 'HOST'
              value: '0.0.0.0'
            }
            {
              name: 'PORT'
              value: '8080'
            }
            {
              name: 'LANGGRAPH_CHECKPOINTER_SETUP'
              value: 'true'
            }
            {
              name: 'LANGGRAPH_SCHEMA'
              value: 'langgraph'
            }
            {
              name: 'APP_SCHEMA'
              value: 'ostubot'
            }
            {
              name: 'AZURE_UAMI_RESOURCE_ID'
              value: processingDbIdentity.id
            }
            {
              name: 'PGHOST'
              value: pgHost
            }
            {
              name: 'PGPORT'
              value: string(pgPort)
            }
            {
              name: 'PGDATABASE'
              value: pgDatabase
            }
            {
              name: 'PGAPPUSER'
              value: pgAppUser
            }
            {
              name: 'PGMIGRATEUSER'
              value: pgMigrateUser
            }
            {
              name: 'PGSSLMODE'
              value: pgSslMode
            }
            {
              name: 'STORE_INTERVIEWS'
              value: storeInterviews
            }
            {
              name: 'OPENAI_HIDE_API_KEY'
              value: openaiHideApiKey
            }
            {
              name: 'OPENAI_ENDPOINT'
              value: openaiEndpoint
            }
            {
              // Sallii Opintopolku-fixture-syötteen (`fixture:<nimi>`) myös
              // NODE_ENV=production -moodissa; ks. jakolinkkiClient.ts.
              name: 'HELPER_SHOW_OPINTOPOLKU_FIXTURES'
              value: helperShowOpintopolkuFixtures
            }
          ], (empty(pgAppPw) ? [] : [
            {
              name: 'PGAPPPW'
              value: pgAppPw
            }
          ]), (empty(pgMigratePw) ? [] : [
            {
              name: 'PGMIGRATEPW'
              value: pgMigratePw
            }
          ]), (internalAuthConfigured ? [
            {
              name: 'INTERNAL_AUTH_SECRET'
              secretRef: 'internal-auth-secret'
            }
          ] : []), (llmKeyEncConfigured ? [
            {
              name: 'LLM_KEY_ENC_KEY'
              secretRef: 'llm-key-enc-key'
            }
          ] : []), (apiKeyPepperConfigured ? [
            {
              name: 'AIMO_API_KEY_PEPPER'
              secretRef: 'api-key-pepper'
            }
          ] : []))
          probes: [
            {
              type: 'liveness'
              httpGet: {
                path: '/health'
                port: 8080
                scheme: 'HTTP'
              }
              initialDelaySeconds: 15
              periodSeconds: 30
              timeoutSeconds: 5
              successThreshold: 1
              failureThreshold: 3
            }
            {
              type: 'readiness'
              httpGet: {
                path: '/health'
                port: 8080
                scheme: 'HTTP'
              }
              initialDelaySeconds: 15
              periodSeconds: 10
              timeoutSeconds: 5
              successThreshold: 1
              failureThreshold: 3
            }
          ]
        }
      ]
      terminationGracePeriodSeconds: 30
      scale: {
        minReplicas: 1
        maxReplicas: 3
      }
    }
  }
}

// UIApp – HTTPS internetistä, ota käyttöön ulkoinen ingress TLS:llä
resource uiApp 'Microsoft.App/containerApps@2026-01-01' = {
  name: uiAppName
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${imagePullIdentity.id}': {}
    }
  }
  properties: {
    managedEnvironmentId: managedEnv.id
    workloadProfileName: 'Consumption'
    configuration: {
      // Sama sisäinen jaettu salaisuus kuin ProcessingApp:lla; UIApp lähettää sen
      // `x-internal-auth`-otsakkeessa sisäisille kutsuille.
      secrets: concat(internalAuthSecretUi, uiAuthSecret)
      ingress: {
        external: true
        targetPort: 8080
        transport: 'auto'
        allowInsecure: false
        traffic: [
          {
            weight: 100
            latestRevision: true
          }
        ]
        customDomains: []
      }
      registries: [
        {
          server: acrLoginServer
          identity: imagePullIdentity.id
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'app'
          image: uiImage
          resources: {
            cpu: any(cpuCores)
            memory: memory
          }
          env: concat(
            [
              {
                name: 'HOST'
                value: '0.0.0.0'
              }
              {
                name: 'PORT'
                value: '8080'
              }
              {
                name: 'PROCESSING_APP_URL'
                value: 'http://${processingAppName}'
              }
              // Ajonaikaiset apuvälineliput; luetaan SSR:ssä ja injektoidaan
              // clientille (ks. app/routes/__root.tsx, app/utils/featureFlags.ts).
              {
                name: 'HELPER_SHOW_STUDENT_PROFILES'
                value: helperShowStudentProfiles
              }
              {
                name: 'HELPER_SHOW_REPLY_SUGGESTIONS'
                value: helperShowReplySuggestions
              }
              {
                name: 'HELPER_SHOW_ANSWER_ANALYSIS'
                value: helperShowAnswerAnalysis
              }
              {
                name: 'HELPER_ALLOW_REGENERATE_REPORT'
                value: helperAllowRegenerateReport
              }
              {
                name: 'HELPER_SHOW_RELATED_LABEL'
                value: helperShowRelatedLabel
              }
              {
                name: 'HELPER_SHOW_OPINTOPOLKU_FIXTURES'
                value: helperShowOpintopolkuFixtures
              }
              {
                name: 'HELPER_SHOW_TUTKINNOT_TOOLS'
                value: helperShowTutkinnotTools
              }
              {
                name: 'HELPER_SHOW_TUTKINNOT_DIFF_FIXTURES'
                value: helperShowTutkinnotDiffFixtures
              }
            ],
            // Aseta hallintaprefiksi vain jos parametri on annettu; muuten sovellus
            // käyttää oletusta ("hallinta"). Ajonaikainen, ei vaadi uutta imagea.
            adminPathPrefix != ''
              ? [
                  {
                    name: 'AIMO_ADMIN_PATH_PREFIX'
                    value: adminPathPrefix
                  }
                ]
              : [],
            internalAuthConfigured
              ? [
                  {
                    name: 'INTERNAL_AUTH_SECRET'
                    secretRef: 'internal-auth-secret'
                  }
                ]
              : []
          )
          probes: [
            {
              type: 'liveness'
              httpGet: {
                path: '/health'
                port: 8080
              }
              initialDelaySeconds: 15
              periodSeconds: 30
              timeoutSeconds: 5
              successThreshold: 1
              failureThreshold: 3
            }
            {
              type: 'readiness'
              httpGet: {
                path: '/health'
                port: 8080
              }
              initialDelaySeconds: 15
              periodSeconds: 10
              timeoutSeconds: 5
              successThreshold: 1
              failureThreshold: 3
            }
          ]
        }
      ]
      scale: {
        minReplicas: 1
        maxReplicas: 1
      }
    }
  }
}

// Authentication configuration for the UI app (Azure AD via Easy Auth)
resource uiAppAuth 'Microsoft.App/containerApps/authConfigs@2026-01-01' = if (aadClientId != '') {
  name: 'current'
  parent: uiApp
  properties: {
    platform: {
      enabled: true
    }
    globalValidation: {
      // RedirectToLoginPage: the platform answers every unauthenticated request
      // with a 302 to login.microsoftonline.com and only forwards authenticated
      // requests to the app, so no app code runs for an unauthenticated caller and
      // a cold first navigation is redirected to login automatically.
      // Trade-off: the platform's 302 is cross-origin, so an unauthenticated
      // sub-resource / `.data` request (e.g. after a mid-session token expiry) is
      // blocked by the `*-src 'self'` CSP until a full-page reload.
      // `excludedPaths` must contain ONLY `/api/raportointi/*`: a listed path is not
      // given the Easy Auth identity headers even when authenticated, which would
      // loop the app-side gate for normal UI/admin paths. The public reporting API
      // is intentionally API-key-authenticated (not Easy Auth), so it must
      // bypass the login redirect — without it the platform 302's API clients to
      // Microsoft login before any key check runs. Keep this list narrow.
      // set-auth-excluded-paths.ps1 sets the same list when auth is enabled afterwards.
      unauthenticatedClientAction: 'RedirectToLoginPage'
      redirectToProvider: 'azureactivedirectory'
      excludedPaths: [
        '/api/raportointi/*'
      ]
    }
    identityProviders: {
      azureActiveDirectory: {
        isAutoProvisioned: true
        registration: {
          clientId: aadClientId
          clientSecretSettingName: 'microsoft-provider-authentication-secret'
          openIdIssuer: '${environment().authentication.loginEndpoint}${aadTenantId}/v2.0'
        }
        validation: {
          allowedAudiences: [
            'api://${aadClientId}'
            aadClientId
          ]
        }
      }
    }
  }
}

// Diagnostic settings: route logs/metrics to Log Analytics
//
// Vain tämän ympäristön omat resurssit ohjataan tänne. ACR ja PostgreSQL ovat kaikkien
// ympäristöjen jakamia, joten niiden diagnostiikka on phase1:ssä: env-kohtaisesta
// mallista käsin viimeksi asennettu ympäristö olisi aina kaapannut jaetut lokit
// omaan työtilaansa.
//
// Diagnostiikka-asetukset jäävät preview-versioon tarkoituksella: uusin vakaa versio on
// 2016-09-01, josta puuttuu mm. `categoryGroup`. Tämä on ainoa preview-API, jota malli
// vielä käyttää.
resource managedEnvDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'cae-to-la'
  scope: managedEnv
  properties: {
    workspaceId: logAnalyticsId
    logs: [
      {
        category: 'ContainerAppConsoleLogs'
        enabled: true
      }
      {
        category: 'ContainerAppSystemLogs'
        enabled: true
      }
      {
        category: 'AppEnvSpringAppConsoleLogs'
        enabled: true
      }
      {
        category: 'AppEnvSessionConsoleLogs'
        enabled: true
      }
      {
        category: 'AppEnvSessionPoolEventLogs'
        enabled: true
      }
      {
        category: 'AppEnvSessionLifeCycleLogs'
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

resource processingAppDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'processingapp-to-la'
  scope: processingApp
  properties: {
    workspaceId: logAnalyticsId
    metrics: [
      {
        category: 'AllMetrics'
        enabled: true
      }
    ]
  }
}

resource uiAppDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'uiapp-to-la'
  scope: uiApp
  properties: {
    workspaceId: logAnalyticsId
    metrics: [
      {
        category: 'AllMetrics'
        enabled: true
      }
    ]
  }
}

output environmentDefaultDomain string = managedEnv.properties.defaultDomain

output uiAppFqdn string = uiApp.properties.configuration.ingress.fqdn

output processingDbIdentityClientId string = processingDbIdentity.properties.clientId

output processingDbIdentityPrincipalId string = processingDbIdentity.properties.principalId
