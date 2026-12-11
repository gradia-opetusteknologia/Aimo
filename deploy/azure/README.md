# Aimo – asennus- ja ylläpito-ohje (Azure)

Tämä ohje on tarkoitettu oppilaitoksen Azure-ylläpitäjille ja Aimon pääkäyttäjille. Se kuvaa Aimon asennuksen Microsoft Azure -pilviympäristöön (luku 2), hallintakäyttöliittymän käytön (luku 3) ja uusien versioiden asentamisen (luku 4).

Asennusskriptit ja Bicep-tiedostot ovat tässä kansiossa (`deploy/azure`). Valmiit konttikuvat julkaistaan repon [GitHub-releaseina](https://github.com/gradia-opetusteknologia/Aimo/releases).

## 1. Johdanto

Aimo on tekoälyavusteinen verkkosovellus aiemman osaamisen tunnistamiseen ammatillisten tutkintojen yhteydessä. Se koostuu kahdesta erillisestä konttipalvelusta sekä niiden käyttämästä tietokannasta ja tekoälypalvelusta.

**UIApp** on selainkäyttöliittymä ja palvelin ja on ainoa internetiin näkyvä komponentti. **ProcessingApp** on taustapalvelu (LangGraph-tilakone ja LLM-integraatio), joka on saavutettavissa vain Container Apps -ympäristön sisältä. Yhteinen tila tallennetaan PostgreSQL-tietokantaan, ja kielimallikutsut ohjataan Azure AI Foundry / Azure OpenAI -palveluun. Sovellukset ajetaan Bun-ajoympäristössä ja pakataan kontteihin.

Azure-ympäristö rakennetaan infrastruktuurikoodina (Bicep), ja se sisältää mm. seuraavat resurssit:

- Azure Container Apps -ympäristö (UIApp- ja ProcessingApp-kontit)
- Azure Container Registry (imaget)
- PostgreSQL Flexible Server
- Azure AI Foundry (OpenAI-mallideploymentit)
- virtuaaliverkko (VNet) yksityisine päätepisteineen (Private Endpoint tietokannalle)
- käyttäjän hallinnoimat identiteetit (image pull ja tietokanta)
- Key Vault salaisuuksille
- Log Analytics -työtila lokitusta varten.

Käyttäjien todennus hoidetaan Container Appsin Easy Auth -ominaisuudella Entra ID:tä vasten. Pääkäyttäjä- ja käyttäjäroolit ratkaistaan Entran App Role -arvoista, ja julkinen raportointirajapinta (`/api/raportointi/*`) on rajattu Easy Authin ulkopuolelle omalla API-avaintodennuksellaan.

![Aimon arkkitehtuuri: selain ja raportointityökalu kutsuvat UIAppia, joka kutsuu sisäverkossa ProcessingAppia; ProcessingApp käyttää AI Foundrya ja PostgreSQL:ää. Kaikki sijaitsee oppilaitoksen omassa Azure-tilauksessa.](kuvat/arkkitehtuuri.png)

Kaikki Aimon osat ja tiedot sijaitsevat oppilaitoksen omassa Azure-tilauksessa. Aimon kehittäjillä tai OSTU-hankkeella ei ole pääsyä oppilaitoksen asennukseen eikä sen tietoihin.

### 1.1 Tietoturva ja kehitysperiaatteet

Aimo on kehitetty OSTU-hankkeessa avoimena lähdekoodina (LGPL-3.0-or-later). Lähdekoodi on julkisesti tarkasteltavissa osoitteessa <https://github.com/gradia-opetusteknologia/Aimo>, joten kuka tahansa voi arvioida, miten sovellus käsittelee tietoja.

- **Oma ympäristö:** Aimo asennetaan oppilaitoksen omaan Azureen. Opiskelijoiden tiedot, haastattelut ja raportit tallentuvat oppilaitoksen omaan tietokantaan.
- **Kielimalli:** Kielimallikutsut tehdään oppilaitoksen omaan Azure AI Foundry -resurssiin, ja ne käsitellään EU:ssa (Data Zone Standard). Microsoft ei käytä Azure OpenAI -palveluun lähetettyä dataa mallien koulutukseen.
- **Kirjautuminen ja oikeudet:** Käyttäjät tunnistetaan oppilaitoksen Entra ID:llä. Pääsy annetaan vain käyttäjille ja ryhmille, joille on annettu User- tai Admin-rooli.
- **Verkko:** Sovelluksista vain käyttöliittymä (UIApp) näkyy internetiin, ja taustapalvelu on sisäverkossa. Sovellukset käyttävät tietokantaa yksityisen yhteyden kautta. Tietokantaan, Key Vaultiin ja kielimalliin pääsee vain Entra ID -tunnistautumisella tai avaimella.
- **Salaisuudet:** Salaisuudet säilytetään Key Vaultissa. Kielimallin API-avain tallennetaan salattuna, ja raportointirajapinnan API-avaimet tiivisteinä.
- **Tietojen säilytys:** Keskeneräiset haastattelut, raportit ja käyttäjätiedot poistetaan automaattisesti säilytysajan jälkeen (oletus 180 päivää). Ajat ovat säädettävissä ympäristömuuttujilla (luku 2.4).
- **Tietosuoja:** Pääkäyttäjä voi muodostaa käyttäjän tiedoista GDPR-tietopyynnön.
- **Vain osaamistietoja:** Haastattelu kysyy vain tutkinnon osaamiseen liittyviä asioita. Aimoa on ohjeistettu olemaan kysymättä terveydestä, seksuaalisesta suuntautumisesta, sukupuoli-identiteetistä, uskonnosta tai politiikasta.
- **Arkaluonteisten viestien hylkäys:** Ennen käsittelyä Aimo arvioi jokaisen opiskelijan viestin. Jos viestissä on henkilötietoja (esim. nimi, osoite, puhelinnumero, henkilötunnus), terveystietoja tai muita arkaluonteisia tietoja, laitonta sisältöä tai osaamiseen liittymätöntä tekstiä, viesti hylätään ja opiskelijaa pyydetään kuvaamaan osaamistaan uudelleen ilman näitä tietoja. Hylättyä viestiä ei tallenneta raporttiin, keskusteluhistoriaan eikä lokeihin, eikä sitä käytetä jatkokysymyksissä. Viesti säilyy haastattelun teknisessä välitilassa, kunnes haastattelu päättyy, enintään noin 100 tuntia (oletus), ja näkyy sen ajan GDPR-tietopyynnössä.
- **Käyttötarkoitus:** Aimo ei ole yleiskäyttöinen chatbot. Haastattelu etenee tutkinnosta muodostettujen aiheiden mukaan, ja aiheeseen liittymättömät viestit sekä yritykset ohjata botti tekemään jotain muuta hylätään samalla tavalla.
- **Tietoturvatestaus:** Aimolle on tehty tietoturva-analyysi ja uhkamallinnus. Kehityksen aikana Aimo on testattu OWASP ZAP- ja Dependency-Check-työkaluilla, ja riippuvuuksien haavoittuvuudet tarkistetaan säännöllisesti. Testausympäristö ei sisälly tähän jakeluun.

### 1.2 Vastuunjako ja ylläpito

Aimo on sovellus, ei palvelu. Jokainen oppilaitos asentaa Aimon omaan Azure-ympäristöönsä ja vastaa itse

- Azure-kustannuksista (kiinteät kulut noin 50–100 €/kk ympäristöä kohden ja kielimalli enintään noin 2 € haastattelua kohden)
- käyttäjähallinnasta Entra ID:ssä
- tutkintojen ja muiden asetusten ylläpidosta hallintakäyttöliittymässä
- uusien versioiden asentamisesta (luku 4).

Aimo ei päivity automaattisesti, eikä kukaan ylläpidä sitä oppilaitoksen puolesta. Valmiit asennuspaketit, ohjeet ja tuki saa Gradialta.

Uudet versiot julkaistaan konttikuvina (`.zip`) repon GitHub-releaseissa. Asennusskripti vie ne oppilaitoksen omaan konttirekisteriin (Azure Container Registry). Näin oppilaitos ei ole riippuvainen ulkopuolisesta konttirekisteristä, jota jonkun pitäisi ylläpitää ja maksaa, ja oppilaitos päättää itse, milloin uusi versio otetaan käyttöön.

## 2. Azure-asennus

> **Huomioitavaa**
>
> 1. Asennus ja ylläpito edellyttää perustietämystä Azuresta (mm. container-sovellukset, Postgres-tietokanta, virtuaaliverkot, Entra ID). Aimon tuki (Gradia) koskee ainoastaan sovellusta, ei Azure-ympäristöä.
> 2. Mikäli et halua asentaa työkaluja (az, psql, podman) omalle koneellesi, käytä erillistä (virtuaali)konetta.
> 3. GPT-5.4-mallin käyttö Azuressa saattaa vaatia hyväksynnän Microsoftilta (mikäli sitä ei ole haettu tilaukselle aiemmin), ja siihen voi mennä useampi tunti tai päivä.
> 4. Kielimalli otetaan käyttöön deployment-tyypillä Data Zone Standard, jotta opiskelijoiden vastauksia käsitellään vain EU:ssa (ks. [AI Foundry -konfiguraatio](#ai-foundry--konfiguraatio)).

### 2.1 Valmistelut

#### 2.1.1 Azure

Azureen tehdään aluksi seuraavat valmistelut. Toimintojen tekemiseen tarvitaan tilaustason (subscription) admin-oikeudet.

**Tilaustason muutokset**

Ota käyttöön seuraavat Resource Providerit, jotka eivät ole oletuksena päällä:

- `Microsoft.App` (Container Apps)
- `Microsoft.OperationalInsights` (Log Analytics)

Muut tarvittavat Resource Providerit rekisteröityvät yleensä automaattisesti ensimmäisen asennuksen yhteydessä. Jos asennus kaatuu virheeseen `MissingSubscriptionRegistration`, ota käyttöön virheilmoituksessa mainittu Resource Provider ja aja asennus uudelleen.

Lisäohjeistus:
<https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/resource-providers-and-types>

**Resource Group**

Tee minkä tahansa niminen resource group Aimo-sovellukselle, johon sovelluksen resurssit asennetaan. Asentajalla tulee olla Owner-oikeudet tälle resurssille (This resource). Resource groupin nimi annetaan myöhemmin parametrina skripteille, joilla asennus suoritetaan.

> **HUOM 1:** Sijoita resource group EU-alueelle. Sweden Central on tällä hetkellä Suomea lähin sijainti.
>
> **HUOM 2:** Container Apps -ympäristön luonti (phase 2) luo lisäksi Azuren hallinnoiman infrastruktuuri-resource groupin (nimi alkaa yleensä `ME_`), joka näkyy oletuksena vain Azure-admineille. Sitä ei muokata käsin, ja siihen kohdistuu myös kustannuksia.

**Tarvittavat Entra ID -oikeudet**

Kohdan 2.2.3 autentikaatiomääritykset vaativat Entra ID:ssä oikeuden luoda App Registration, antaa sille ylläpitäjän suostumus (admin consent, `User.Read`) ja roolittaa käyttäjät Enterprise Appiin. Nämä onnistuvat esim. roolilla *Cloud Application Administrator* tai *Application Administrator*. Jos asentajalla ei ole niitä, pyydä organisaation Entra-ylläpitäjää tekemään kohta 2.2.3.

#### 2.1.2 Asennustyökalut omalle koneelle

Seuraavat työkalut tulee asentaa omalle koneelle, jotta asennus onnistuu. Ohjeistus on kirjoitettu Windows 10/11 -yhteensopivaksi.

**PowerShell 7**

Asennusskriptit vaativat PowerShell 7 -kehotteen. Windowsin mukana tuleva "Windows PowerShell" ei riitä. Mikäli PowerShell 7 -nimistä kehotetta ei löydy, asenna se esim.

```powershell
winget install -e --id Microsoft.Powershell
```

Lisätietoja tarvittaessa: <https://aka.ms/PSWindows>. Käynnistä sitten PowerShell 7 -kehote ja tarkista, että se näyttää käynnistyessään versionumeroksi 7.x.x.

**Azure CLI**

Asenna (tai päivitä) Azure CLI. Version on oltava vähintään 2.78.0.

```powershell
winget install -e --id Microsoft.AzureCLI
az --version
```

Asenna (tai päivitä) Bicep-laajennus:

```powershell
az bicep install
az bicep upgrade
az bicep version
```

**psql**

Asenna psql-komentorivityökalu, joka tulee PostgreSQL-asennuksen mukana. Lataus:
<https://www.postgresql.org/download/windows/> (tarkalla versiolla ei ole väliä, testattu v17).
Asennusvalinnassa riittää Command Line Tools, koko tietokantaa ei tarvitse asentaa.

```powershell
psql --version
```

Mikäli `psql` ei löydy, tarkista että sen kansio on `PATH`-ympäristömuuttujassa.

**Podman**

Podmanin avulla siirretään konttisovellukset (container image) Azuren konttirekisteriin. Asennus on helpointa tehdä Podman Desktop -ohjelmalla:

```powershell
winget install RedHat.Podman-Desktop
```

Seuraa asennusohjetta kokonaisuudessaan:
<https://podman-desktop.io/docs/installation/windows-install>. Podman container engine on
asennettava ja lisäksi konfiguroitava WSL2 jollakin Linux-jakelulla, jos sitä ei ole tehty aiemmin. Varmista, että Podman on RUNNING-tilassa, ja testaa:

```powershell
podman --version
```

**Asennustiedostot**

Lataa tämä kansio (`deploy/azure`) omalle koneellesi kloonaamalla repo tai lataamalla se GitHubista zip-pakettina (*Code → Download ZIP*). Releasen lähdekoodipakettia (Source code) voi käyttää vain, jos siinä on `deploy/azure`-kansio; vanhimmissa releaseissa sitä ei ole. Kaikki tämän ohjeen komennot ajetaan tässä kansiossa.

Windows merkitsee internetistä ladatun zipin tiedostot ladatuiksi, eikä PowerShell silloin aja skriptejä ("is not digitally signed"). Poista merkintä kerran purun jälkeen tässä kansiossa:

```powershell
Get-ChildItem -Recurse -Filter *.ps1 | Unblock-File
```

#### 2.1.3 Bicep-asetusmuutokset

Aimon resurssit asennetaan Azureen Bicep-tiedostojen avulla. Bicep-tiedostot kuvaavat Azure-resurssit ja niiden parametrit. Päätasolla on `ostubot.bicep`, joka sisältää asennusparametrit. `bicep`-alikansiossa ovat varsinaiset resurssikuvaukset.

**Pakolliset asetusmuutokset**

Avaa `ostubot.bicep` tekstieditoriin. Tiedoston alusta löytyvät seuraavat muuttujat:

1. **`resourcePrefix`** – oppilaitoskohtainen tunniste, esim. `esimerkki`. Azure vaatii, että tietyt resurssinimet ovat yksilöllisiä koko Azuressa, koska ne tulevat saman DNS-domainin alle. Älä jätä oletusarvoa `oppilaitos` äläkä tyhjää arvoa. Tunniste saa olla enintään 10 pientä kirjainta tai numeroa, eikä siinä saa olla erikoismerkkejä (ei myöskään väliviivaa). `resourcePrefix` vaikuttaa muuttujiin `acrName`, `aiFoundryName`, `postgresServerName` ja `keyVaultName`.
2. **`containerTag`** – asennettavan julkaisun tagi (esim. `081226`). Oletusarvo vastaa sitä julkaisua, jonka mukana tiedosto on tullut.
3. **`databaseIpStart`, `databaseIpEnd`** – julkinen IP-osoitealue, josta tietokantaan sallitaan ylläpitoyhteys internetistä. **Aseta vähintään `databaseIpStart`:** tietokannan alustus (`run-ostubot-sql.ps1`) ottaa yhteyden asentajan koneelta, eikä se onnistu ilman palomuurisääntöä. Käytä asentajan koneen (tai organisaation) julkista IP-osoitetta; sen näkee esim. komennolla `curl.exe -s https://api.ipify.org`. Jos `databaseIpEnd` jätetään tyhjäksi, sallitaan vain alkuosoite. Sama sääntö sallii myöhemmin ylläpitoyhteydet (esim. DBeaver). Jos osoite muuttuu, päivitä arvo ja aja phase 1 uudelleen parametrilla `-UseExistingVnet $true`.

**Valinnaiset asetusmuutokset**

Asennus luo kaikki resurssit itse. Jos kielimallina halutaan käyttää olemassa olevaa Azure OpenAI- tai AI Foundry -resurssia, asennus tehdään silti sellaisenaan, ja kielimallin osoite ja avain vaihdetaan asennuksen jälkeen hallintakäyttöliittymän LLM-asetuksissa. Resurssien poistaminen Bicep-tiedostoista ei ole tuettu, koska muut resurssit ja tulosteet viittaavat niihin.

### 2.2 Asennus

#### 2.2.1 Johdanto

Asennus suoritetaan valmiiden PowerShell-skriptien avulla asentajan omalta koneelta.

Skriptit tukevat kolmea ympäristöä: `dev`, `test` ja `prod`. Harjoitteluasennuksen voi tehdä esim. nimellä `test` ja varsinaisen tuotantokäytön nimellä `prod`. Älä käytä `dev`-ympäristöä oppilaitoksen asennuksissa: siinä ovat oletuksena päällä kehittäjän apuvälineet (esim. esimerkkiopiskelijat ja vastausanalyysi).

> **HUOM:** Saman resource groupin ympäristöt jakavat tietokantapalvelimen, Key Vaultin ja tietokantaidentiteetin, joten ne eivät ole tietoturvaraja: murrettu test-ympäristön kontti pääsisi myös prod-ympäristön tietoihin. Jos test-ympäristössä on prodia vähemmän valvottuja käyttäjiä tai dataa, asenna tuotanto omaan resource groupiinsa omalla `resourcePrefix`illä.

Jokaisen skriptin voi ajaa ensin kuivana lisäämällä komentoon `-WhatIf`. Skripti tekee silloin kaikki tarkistukset ja kertoo, mitä se tekisi, mutta ei muuta mitään:

| Skripti | `-WhatIf` |
| --- | --- |
| `deploy-ostubot-bicep.ps1` | Azuren what-if-analyysi, luotavat Key Vault -salaisuudet ja (phase 2) konttikuvien löytyminen ACR:stä |
| `push-to-acr.ps1` | tarkistaa ACR:n, releasen latauslinkit ja zip-tiedostojen tagit |
| `run-ostubot-sql.ps1` | testaa tietokantayhteyden lukukyselyllä, ei aja SQL:ää |
| `set-auth-excluded-paths.ps1` | näyttää nykyiset ja muutettavat rajatut polut |
| `update-pgpass.ps1` | hakee tokenin, ei kirjoita pgpass-tiedostoa |

#### 2.2.2 Asennusohjeistus

**Azure-kirjautuminen**

Kirjaudu ensimmäisenä PowerShell-kehotteessa Azureen:

```powershell
az login --tenant <tenant-id>
```

Komento avaa ikkunan, jossa valitaan Microsoft-tunnus, ja sen jälkeen konsolista valitaan aktiivinen tilaus (subscription).

**Phase 1 -resurssien luonti**

Esiehto: `az login` ajettuna.

Phase 1 -resurssit ovat yleisiä resursseja, jotka jaetaan eri ympäristöjen kesken, esim. VNet, tietokanta, Container Registry, AI Foundry ja Key Vault. Asenna ne valmiin skriptin avulla. `-ResourceGroup`-parametriin tulee aiemmin Aimoa varten tehty resource group.

```powershell
.\deploy-ostubot-bicep.ps1 -RunPhase 1 -ResourceGroup <rg-nimi>
```

Mikäli asennus epäonnistuu, az-työkalu tulostaa virheen. Onnistuminen ilmaistaan JSON-tulosteella luoduista resursseista.

> **HUOM:** Jos skripti ajetaan myöhemmin uudestaan olemassa olevan asennuksen päälle, Azure saattaa yrittää poistaa käytössä olevia aliverkkoja, jolloin ajo epäonnistuu. Tämän voi kiertää parametrilla `-UseExistingVnet $true`.

**Sovelluksen vienti konttirekisteriin**

Esiehto: `az login` ajettuna.

Sovellukset (UIApp ja ProcessingApp) toimitetaan konttikuvina. Katso ACR:n resurssinimi Azuren portaalista (esim. `esimerkkiostubotacr`, ilman `.azurecr.io`-päätettä) ja asennettavan julkaisun tagi [releaseista](https://github.com/gradia-opetusteknologia/Aimo/releases). Skripti lataa julkaisun konttikuvat `images`-kansioon ja vie ne ACR:ään:

```powershell
.\push-to-acr.ps1 -AcrName <acr-nimi> -Release <tagi>
```

Jos olet ladannut zip-tiedostot (`ostubot-uiapp.zip`, `ostubot-processingapp.zip`) itse `images`-kansioon, jätä `-Release` pois. Skripti ilmoittaa, kun se on valmis tai jos tuli virhe, ja tulostaa lopuksi ACR:ään viedyt tagit.

**Tietokannan alustus**

Esiehdot: `az login` ajettuna, `psql` asennettuna ja asentajan julkinen IP-osoite asetettuna `databaseIpStart`-parametriin ennen phase 1:tä (ks. kohta 2.1.3).

Bicep-asennus ei automaattisesti luvita asentajan Entra ID -tunnusta hallinnoimaan tietokantaa. Tätä tarvitaan tietokannan alustuksessa ja tarvittaessa myöhemmin, jos tietokantaa käsitellään omalta koneelta (esim. DBeaverilla). Luvitus tehdään Azuren portaalissa kohdasta *&lt;tietokantapalvelin&gt; → Security → Authentication → Add Microsoft Entra administrators*.

> **HUOM:** Ylläpitäjämuutos käynnistää tietokannan uudelleen, joten luvita mieluummin Entra ID -ryhmä kuin yksittäisiä käyttäjiä.

![Microsoft Entra administrators -näkymä, johon on lisätty ryhmä](kuvat/entra-yllapitaja.png)

Lisätietoja Entra ID -autentikaatiosta:
<https://learn.microsoft.com/en-us/azure/postgresql/security/security-entra-concepts>

Tee sitten tietokannan alustus. `-Env`-parametriin tulee ympäristön nimi, `-PostgresName`- parametriin tietokantapalvelimen resurssinimi ilman `.postgres.database.azure.com`-päätettä (esim. `esimerkkiostubot-database`) ja `-ResourceGroup`-parametriin resource group kuten aiemmin.

```powershell
.\run-ostubot-sql.ps1 -Env <env> -PostgresName <pg-resurssi> -ResourceGroup <rg-nimi>
```

Skripti kirjautuu tietokantaan oletuksena asentajan omalla Entra ID -tunnuksella. Jos ylläpitäjäksi on lisätty ryhmä eikä asentajaa itseään, kirjaudutaan ryhmän nimellä: lisää komentoon `-PgUser '<ryhmän nimi>'` (nimi kuten se näkyy *Microsoft Entra administrators* -listassa).

Skripti ilmoittaa, kun se on valmis tai jos tuli virhe. Jos yhteys ei onnistu, tarkista ylläpitäjäluvitus ja se, että palomuurisääntö sallii koneesi nykyisen IP-osoitteen.

<a id="ai-foundry--konfiguraatio"></a>

**AI Foundry -konfiguraatio**

OpenAI-mallien deployment tehdään Azuren portaalissa phase 1:ssä luodussa AI Foundry -resurssissa. Vaikka sovellus toimii teoriassa myös OpenAI:n omalla rajapinnalla, käytä Azurea: se on yleisesti ottaen luotettavampi, ja siinä on pienemmät viiveet.

Tee deployment seuraavasta mallista (*My assets → Models + endpoints → Deploy model → Customize*):

| Asetus | Arvo |
| --- | --- |
| Malli | `gpt-5.4` |
| Deployment name | `gpt-5.4` (sama nimi syötetään myöhemmin hallintakäyttöliittymään) |
| Deployment type | Data Zone Standard |
| Tokens per minute | ks. HUOM alla |

![AI Foundryn Model deployments -näkymä, jossa gpt-5.4 on valittuna](kuvat/mallin-deploy.png)

Lisäohjeistus deploymenteista:
<https://learn.microsoft.com/en-us/azure/ai-foundry/foundry-models/how-to/deploy-foundry-models?view=foundry&preserve-view=true>

> **HUOM:** Älä käytä oletusarvoa Global Standard. Silloin Azure voi käsitellä kielimallikutsut missä tahansa maailman datakeskuksessa, vaikka Foundry-resurssi sijaitsisi Sweden Centralissa. Data Zone Standard pitää käsittelyn EU:n datavyöhykkeellä. Data Zone -kiintiö on erillinen Global-kiintiöstä: uuden tilauksen oletuskiintiö gpt-5.4:lle on 100 000 TPM, mikä ei riitä Aimolle, joten hae lisää kiintiötä.
>
> **HUOM:** Jokainen malli tarvitsee vähintään 250 000 tokens per minute (TPM), suositus 500 000–750 000. Mikäli tilauksen kiintiö on käytetty loppuun, sitä täytyy hakea lisää:
> <https://learn.microsoft.com/en-us/azure/ai-foundry/how-to/quota?view=foundry&preserve-view=true>
>
> **HUOM:** Varmista, että Azure tekee deploymentit saman Foundry-resurssin alle. Jos kiintiö on loppu, Azure ehdottaa harhaanjohtavasti uuden Foundry-resurssin luontia toiselle alueelle.
>
> **HUOM:** gpt-5.4-mallin käyttö pitää hyväksyttää Microsoftilla, jos sitä ei ole aiemmin tehty tilaukselle. Deployment-sivu tarjoaa linkin lomakkeeseen. Syötä lomakkeelle yleiset tiedot, ja kun kysytään perusteluita, kirjoita esim. "Required by Langchain based agent-software". Asennuksessa voi edetä, vaikka hyväksyntää ei ole vielä saatu, mutta sovellus ei toimi odotetusti ennen hyväksyntää.
>
> **HUOM:** gpt-5.4 (versio 2026-03-05) poistuu käytöstä 2.9.2027. Microsoftin elinkaarikäytännön mukaan malli on noin maaliskuusta 2027 alkaen tarjolla vain tilauksille, joissa sitä on jo käytetty, joten tee deployment ajoissa. Data Zone Standard -deployment päivittyy poistumispäivänä automaattisesti Microsoftin nimeämään korvaavaan malliin.

**Phase 2 -resurssien luonti**

Esiehto: `az login` ajettuna.

Asenna phase 2 -resurssit (sovellukset) valmiin skriptin avulla. Varmista, että `-Env`- ja `-ResourceGroup`-parametrit ovat samat kuin aiemmin.

```powershell
.\deploy-ostubot-bicep.ps1 -Env <env> -RunPhase 2 -ResourceGroup <rg-nimi>
```

Sovellukset käynnistyvät tämän jälkeen automaattisesti. UI-sovelluksen julkinen osoite (*Application Url*) löytyy Azuren portaalista Container App -resurssin `ostubot-uiapp-<env>` Overview-sivulta.

#### 2.2.3 Entra ID -autentikaatio

Aimo tarvitsee Azure-ympäristössä Entra ID -autentikoinnin käyttäjien ja roolien määrittämiseen. Tämä tehdään laittamalla UIApp-sovellukselle autentikaatio päälle ja luomalla App Registration- ja Enterprise App -resurssit.

> **HUOM:** Aimon tuki ei kata sitä, miten web-ympäristön tietoturva toteutetaan organisaatiokohtaisesti, mutta alla on kuvattu Aimon vaatimukset autentikaation osalta.

**Autentikaatio**

UIApp-sovellukselle (`ostubot-uiapp-<env>`) määritellään autentikaatio esim. Azuren portaalin kautta kohdasta *Security → Authentication*. Identity provideriksi valitaan Microsoft Entra ID.

**App Registration**

- Branding and Properties
  - Name: Aimo
  - Homepage URL: &lt;sovelluksen julkaistava osoite&gt;
  - Publisher verification: valinnainen; vaatii Microsoft Partner Network -tunnuksen (MPN ID), eikä sitä tarvita oman organisaation sisäisessä käytössä
- Authentication
  - Web – Redirect URLs: `<sovelluksen julkaistava osoite>/.auth/login/aad/callback`
  - Implicit grant and hybrid flows
    - Ei päällä: Access tokens
    - Päällä: ID tokens
- API permissions
  - Microsoft Graph: User.Read – Delegated (lisää myös granted)
- Expose an API
  - Scopes: `api://<Application (client) ID>/user_impersonation` – Admins and users
  - Authorized client applications: Admins and users
- App roles
  - Luo kaksi roolia. Value-kentän on täsmättävä **täsmälleen** sovelluksen ympäristömuuttujiin (oletukset alla):
    - Display name: User · Allowed member types: Users/Groups · Value: `User` · Description: Tavallinen käyttäjä
    - Display name: Admin · Allowed member types: Users/Groups · Value: `Admin` · Description: Pääkäyttäjä (hallintakäyttöliittymä)
  - Value on kirjainkokoherkkä, ja sen on vastattava Container Appin muuttujia `AIMO_USER_ROLE` (oletus `User`) ja `AIMO_ADMIN_ROLE` (oletus `Admin`). Jos käytät eri arvoja (esim. organisaation nimeämiskäytäntö), aseta samat arvot sekä App Roleen että ympäristömuuttujiin.

**Enterprise App**

- Properties
  - Name: Aimo
  - Homepage URL: &lt;sovelluksen julkaistava osoite&gt;
  - Muut asetukset organisaation politiikan mukaan
- Users and Groups
  - Lisää luvitettavat henkilöt tai ryhmät ja valitse jokaiselle rooli:
    - Admin → pääkäyttäjät (hallintakäyttöliittymä ja tavallinen käyttö)
    - User → tavalliset käyttäjät (opiskelijat ja ohjaajat)
  - Ilman roolivalintaa kirjautuminen onnistuu, mutta sovellus estää pääsyn.
  - Ryhmien käyttö roolituksessa (App Role → ryhmä) edellyttää Microsoft Entra ID P1/P2 -lisenssiä. Ilman sitä roolit on määritettävä käyttäjäkohtaisesti.
- Security
  - Permissions: Microsoft Graph – User.Read – Sign in and read user profile – Delegated

**Miksi myös tavalliset käyttäjät roolitetaan?** Aimo tarkistaa jokaisesta pyynnöstä, että käyttäjällä on User- tai Admin-rooli. Pelkkä kirjautuminen ei riitä. Näin oppilaitos päättää yhdessä paikassa (*Enterprise App → Users and groups*), ketkä Aimoa saavat käyttää, ja lista luvitetuista on aina nähtävissä. Roolitus pysyy voimassa, vaikka *Assignment required* -asetusta muutettaisiin myöhemmin.

Suositus: anna User-rooli valmiille ryhmille (esim. oppilaitoksen opiskelijat ja opettajat) yksittäisten henkilöiden sijaan. Tällöin uudet opiskelijat saavat pääsyn automaattisesti ryhmän kautta.

**Raportointirajapinnan poikkeus** (pakollinen, jos käytät Power BI:tä tai muuta raportointia)

Kun autentikaatio on kytketty päälle, aja PowerShell 7:llä:

```powershell
.\set-auth-excluded-paths.ps1 -ResourceGroup <rg-nimi> -Env <env>
```

Skripti rajaa polun `/api/raportointi/*` kirjautumisen ulkopuolelle, jotta rajapintaa voi kutsua API-avaimella. Muut autentikaatioasetukset säilyvät ennallaan. Älä lisää rajaukseen muita polkuja: niissä Aimo ei saa käyttäjän tunnistetietoja, ja kirjautuminen jää silmukkaan.

> **HUOM:** Skripti tarvitsee oikeuden lukea Container Appin salaisuudet. Azure huomioi tässä vain suoraan omalle tunnukselle annetun roolin, joten ryhmän kautta saatu Owner- tai Contributor-rooli ei riitä. Anna itsellesi tarvittaessa Contributor-rooli suoraan resource groupiin.

**Uudelleenkäynnistys ja tarkistus** (pakollinen)

UIApp tarkistaa käynnistyttyään, onko kirjautuminen päällä. Jos sovellus ehti käynnistyä ennen kuin autentikaatio kytkettiin päälle, se jättää identiteettitiedot huomiotta uudelleenkäynnistykseen asti, eikä kukaan pääse kirjautumaan. Käynnistä siksi UIAppin revisio uudelleen, kun autentikaatio on määritetty: *`ostubot-uiapp-<env>` → Application → Revisions and replicas → Restart*. Tarkista sen jälkeen sovelluksen lokista (*Monitoring → Log stream*), ettei siinä ole `[easy-auth]`-virhettä, ja kirjaudu Aimoon kokeeksi.

**Ulkopuoliset käyttäjät (oma Microsoft-tunnus)**

Aimoa voivat käyttää myös henkilöt, joilla ei ole oppilaitoksen tunnusta, esimerkiksi hakeutujat tai opiskelijat, joiden opinnot eivät ole vielä alkaneet. Heidät lisätään oppilaitoksen Entra ID:hen vieraskäyttäjiksi (guest) ja luvitetaan Aimoon kuten muutkin käyttäjät. Aimo ei itse tunnista ulkopuolisia tunnuksia: ilman vieraskäyttäjää ja User-roolia kirjautuminen onnistuu, mutta pääsy estetään.

Suositeltu tapa:

1. Luo Entra ID:hen ryhmä, esim. *Aimo – ulkopuoliset käyttäjät*, ja anna ryhmälle Aimon Enterprise Appissa rooli User (*Users and groups → Add user/group*).
2. Kutsu käyttäjät vieraiksi. Muutama käyttäjä: *Entra → Users → New user → Invite external user*. Useampi kerralla: *Entra → Users → Bulk operations → Bulk invite* (CSV, jossa sähköpostiosoite ja kutsun uudelleenohjausosoitteena Aimon osoite).
3. Lisää kutsutut ryhmään. Bulk invite -tiedostossa ryhmää ei voi antaa, joten tee lisäys ryhmän *Members → Bulk operations → Import members* -toiminnolla.
4. Käyttäjä hyväksyy sähköpostiin tulevan kutsun ja kirjautuu Aimoon omalla Microsoft-tunnuksellaan.

> **HUOM:** Ryhmän käyttö roolituksessa vaatii Microsoft Entra ID P1 -lisenssin. Ilman sitä User-rooli annetaan jokaiselle vieraalle erikseen. Vieraskäyttäjät laskutetaan kuukausittain aktiivisten käyttäjien (MAU) mukaan, ja ensimmäiset 50 000 ovat maksuttomia.
>
> **HUOM:** Aimo poistaa ulkopuolisen käyttäjän tiedot omasta tietokannastaan säilytysajan (oletus 180 päivää) jälkeen, mutta vieraskäyttäjä jää Entra ID:hen. Poista vieraat, kun heidän ei enää tarvitse käyttää Aimoa.

Jos ulkopuolisia käyttäjiä on paljon tai pääsyn halutaan vanhenevan automaattisesti, harkitse Entra ID:n käyttöoikeuspakettia (*Entitlement management → Access package*; vaatii P2- tai ID Governance -lisenssin). Silloin käyttäjä pyytää pääsyä linkistä, ja vieraskäyttäjän luonti, ryhmään lisäys ja poisto voimassaolon päättyessä hoituvat automaattisesti.

#### 2.2.4 Kielimallin API-avain (pakollinen)

Esiehto: phase 2 on asennettu, Entra ID -autentikaatio on tehty ja omalle tunnuksellesi on annettu Admin-rooli.

Aimo ei pysty käymään haastatteluja ennen kuin kielimallin API-avain on syötetty. Avainta ei viedä asennusskripteillä, vaan se tallennetaan salattuna tietokantaan hallintakäyttöliittymän kautta.

1. Hae avain Azuren portaalista: *AI Foundry -resurssi → Resource Management → Keys and Endpoint → KEY 1*.
2. Avaa `<sovelluksen julkaistava osoite>/hallinta` ja valitse *LLM (OpenAI)*.
3. Tarkista OpenAI-osoite (endpoint). Asennus on täyttänyt sen valmiiksi muotoon `https://<foundry-resurssi>.cognitiveservices.azure.com/openai/v1/`. Osoitteen on päätyttävä `/openai/v1/`. Älä käytä Foundry-portaalissa näkyvää `.../models`-osoitetta. Muuta osoitetta vain, jos käytät toista Foundry-resurssia.
4. Liitä API-avain kenttään.
5. Tarkista, että chat- ja thinking-mallin nimi on sama kuin deploymentin nimi (oletus `gpt-5.4`).
6. Aja sivun testikutsut. Kun ne onnistuvat, paina *Tallenna*.

### 2.3 Vinkkejä sovelluksen ylläpitoon

#### 2.3.1 pgpass-tiedosto

`update-pgpass.ps1` luo pgpass-tiedoston, jota voi käyttää esim. DBeaverissa tietokannan autentikaatioon omalta koneelta. Aja ensin `az login`, sillä skripti hakee Azuresta tokenin (joka on voimassa rajallisen ajan).

```powershell
.\update-pgpass.ps1 -PgHost <pg-resurssi>.postgres.database.azure.com
```

#### 2.3.2 Sovellusloki

Sovellukset kirjoittavat lokia stdoutiin, ja sen saa näkyviin esim. Container Appin *Log stream* -kohdasta. Tätä kautta voi havainnoida esim. sovelluksen virhetilanteita.

#### 2.3.3 Resurssiseuranta

Sovellusten suoritin-, muisti- ja pyyntömääriä voi seurata Azuren portaalissa kohdasta *Container App → Monitoring → Metrics*. Valmiita näkymiä tarjoaa *Azure Monitor dashboards with Grafana*, esim. *Container Apps → Container App View*.

### 2.4 Ympäristömuuttujat

Konttisovellusten ympäristömuuttujat ja salaisuudet määritellään tiedostossa `bicep/ostubot_phase2.bicep`, ja ne asetetaan phase 2 -asennuksen yhteydessä. Voimassa olevat arvot näkee Azuren portaalista: *Container App → Application → Containers → Environment variables*.

Kaikkia taulukon muuttujia ei aseteta asennuksessa. Osalla on sovelluksessa oikea oletusarvo (*Arvo*-sarake), joten niitä ei näy portaalissa. Muuttujan tarvitsee lisätä vain, jos oletusta halutaan muuttaa.

> **HUOM:** Phase 2 -asennus kirjoittaa sovellusten ympäristömuuttujat kokonaan uudelleen `bicep/ostubot_phase2.bicep`in mukaisiksi. Portaalissa lisätyt tai muutetut muuttujat (esim. `AIMO_ADMIN_ROLE`, säilytysajat) ja omat domainit katoavat, kun phase 2 ajetaan uudelleen. Lisää pysyvät muutokset siksi `bicep/ostubot_phase2.bicep`iin, tai kirjaa ne ylös ja palauta ne jokaisen phase 2 -ajon jälkeen. `-WhatIf` näyttää etukäteen, mitkä muuttujat poistuisivat.

#### 2.4.1 ProcessingApp

| Muuttuja | Arvo | Pakollinen | Merkitys |
| --- | --- | --- | --- |
| `HOST` | `0.0.0.0` | X | Kuunneltava verkko-osoite |
| `PORT` | `8080` | X | Kuunneltava portti |
| `PGHOST` | `<palvelin>.postgres.database.azure.com` | X | Tietokantapalvelin |
| `PGPORT` | `5432` | X | Tietokantaportti |
| `PGDATABASE` | `ostubot-<env>` | X | Ympäristön tietokanta |
| `PGAPPUSER` | `ostubot-appuser-<env>` | X | Sovelluksen tietokantarooli |
| `PGMIGRATEUSER` | `ostubot-migrationuser-<env>` | X | Migraatioiden tietokantarooli |
| `PGSSLMODE` | `require` | X | Salattu tietokantayhteys |
| `AZURE_UAMI_RESOURCE_ID` | &lt;identiteetin resurssitunnus&gt; | X | Identiteetti, jolla tietokantaan kirjaudutaan |
| `APP_SCHEMA` | `ostubot` | X | Sovelluksen tietokantaskeema |
| `LANGGRAPH_SCHEMA` | `langgraph` | X | Haastattelun tilakoneen skeema |
| `LANGGRAPH_CHECKPOINTER_SETUP` | `true` | X | Luo tilakoneen taulut käynnistyksessä |
| `INTERNAL_AUTH_SECRET` | &lt;salaisuusviite&gt; | X | Sisäisten kutsujen jaettu salaisuus |
| `LLM_KEY_ENC_KEY` | &lt;salaisuusviite&gt; | X | LLM-API-avaimen salaus (Key Vault) |
| `AIMO_API_KEY_PEPPER` | &lt;salaisuusviite&gt; | X | API-avainten tiivisteet (Key Vault) |
| `STORE_INTERVIEWS` | `true` | | Tallennetaanko haastattelun suunnitelma, historia ja raportti tietokantaan |
| `OPENAI_HIDE_API_KEY` | `true` | | Piilottaa LLM-API-avaimen hallintakäyttöliittymässä myös muokkaustilassa |
| `OPENAI_ENDPOINT` | `https://<AI Foundry>.cognitiveservices.azure.com/openai/v1/` | X | Kielimallin osoite; Bicep muodostaa sen AI Foundry -resurssin nimestä |
| `HELPER_SHOW_OPINTOPOLKU_FIXTURES` | `false` | | Sallii testisyötteet Opintopolku-jakolinkin tilalla; vain kehitykseen (ks. 2.4.2) |
| `DB_CONNECT_RETRIES` | `3` | | Tietokantayhteyden uudelleenyritykset käynnistyksessä |
| `RAPORTTI_LLM_MAX_CONCURRENCY` | `12` | | Raportin LLM-kutsujen rinnakkaisuus |
| `AIMO_SESSION_RETENTION_DAYS` | `180` | | Keskeneräisten istuntojen säilytys päivinä (viimeisestä muokkauksesta) |
| `AIMO_REPORT_RETENTION_DAYS` | `180` | | Valmiiden raporttien säilytys päivinä (valmistumisesta) |
| `AIMO_USER_RETENTION_DAYS` | `180` | | Käyttäjäidentiteettien säilytys päivinä (viimeisestä kirjautumisesta) |
| `CHECKPOINTER_TTL_HOURS` | `100` | | Haastattelun välitilan säilytys tunteina |
| `STATISTICS_RETENTION_DAYS` | `1825` | | Tilastotietojen säilytys päivinä (5 vuotta) |
| `SESSION_CLEANUP_ENABLED` | `true` | | Istuntojen siivous päälle/pois |
| `REPORT_CLEANUP_ENABLED` | `true` | | Raporttien siivous päälle/pois |
| `CHECKPOINTER_CLEANUP_ENABLED` | `true` | | Välitilan siivous päälle/pois |
| `STATISTICS_CLEANUP_ENABLED` | `true` | | Tilastojen siivous päälle/pois |
| `DB_CLEANUP_LOCAL_HOUR` | `2` | | Siivouksen ajohetki, tunti (palvelimen paikallinen aika) |
| `DB_CLEANUP_LOCAL_MINUTE` | `0` | | Siivouksen ajohetki, minuutti |

#### 2.4.2 UIApp

| Muuttuja | Arvo | Pakollinen | Merkitys |
| --- | --- | --- | --- |
| `HOST` | `0.0.0.0` | X | Kuunneltava verkko-osoite |
| `PORT` | `8080` | X | Kuunneltava portti |
| `PROCESSING_APP_URL` | `http://ostubot-processingapp-<env>` | X | Taustapalvelun sisäinen osoite |
| `INTERNAL_AUTH_SECRET` | &lt;salaisuusviite&gt; | X | Sama jaettu salaisuus kuin ProcessingAppilla |
| `AIMO_ADMIN_PATH_PREFIX` | `hallinta` | | Hallintakäyttöliittymän URL-polku |
| `AIMO_ADMIN_ROLE` | `Admin` | | Pääkäyttäjäroolin nimi; vastattava täsmälleen Entran App Role -arvoa |
| `AIMO_USER_ROLE` | `User` | | Käyttäjäroolin nimi |
| `AIMO_AUTH_DEBUG` | `false` | | Kirjaa tunnistautumisen yksityiskohdat lokiin; vain vianetsintään |
| `HELPER_SHOW_*`, `HELPER_ALLOW_*` | `false` | | Kehittäjän apuvälineet (esim. vastausehdotukset, vastausanalyysi, raportin uudelleenluonti, testisyötteet) |

`HELPER_*`-liput ovat oletuksena päällä vain, kun ympäristön nimi on `dev`. Ne näyttävät käyttäjille kehitystä varten tarkoitettuja toimintoja, minkä vuoksi tuotantoympäristöä ei pidä nimetä `dev`:ksi. Liput voi asettaa erikseen `ostubot.bicep`in `helper*`-parametreilla.

### 2.5 Vianetsintä

**Azure CLI**

- Tarkista toimivuus: `az --version`.
- Kirjaudu uudestaan, jos kirjautuminen on vanhentunut.

**ACR**

- Tarkista identiteetin `ostubot-uai-acr-pull` AcrPull-luvitus, jos sovellus ei saa ACR:ään yhteyttä.

**UIApp**

- Tarkista VNetin ja ingressin toiminta, jos julkista osoitetta ei synny.

**ProcessingApp**

- Tarkista `PG*`-ympäristömuuttujat, jos tietokantayhteys ei muodostu.
- Tarkista AI Foundrysta mallin deployment-asetukset, jos LLM-kyselyt aikakatkeavat, ja kokeile kasvattaa deploymentin TPM-arvoa.
- Tarkista hallintakäyttöliittymän *LLM (OpenAI)* -sivulta API-avain ja aja testikutsut, jos haastattelu ei etene (ks. luku 2.2.4).

**Raportointirajapinta**

- Jos Power BI tai muu raportointityökalu saa kirjautumissivun tai 302-uudelleenohjauksen, polku `/api/raportointi/*` puuttuu Easy Authin poikkeuksista. Aja `set-auth-excluded-paths.ps1` (ks. luku 2.2.3).

### 2.6 Sovelluksen testaus

#### 2.6.1 Opiskelijan käyttöliittymä

1. Siirry UIAppin julkiseen osoitteeseen (tai muuhun osoitteeseen, jos sinulla on ohjaus toisessa palvelussa).
2. Tarkista, että kirjautumistiedot näkyvät.
3. Aloita esitietojen syöttö. Valitse Opinnot-sivulta muutama satunnainen opinto ja täytä kentät kuvitteellisilla arvoilla. Halutessasi voit täyttää muitakin esitietoja.
4. Varmista, että esitietojen lopuksi näkyy yhteenveto ja voit siirtyä haastatteluun.
5. Tarkista, että haastattelunäkymä toimii, voit vastata kysymyksiin ja keskustelu on järkevää. Haastattelun aikana voit nopeuttaa testausta kirjoittamalla keskusteluun "seuraava aihe" tai "lopeta haastattelu".
6. Tarkista lopuksi, että raportti aukeaa ja myös PDF-muotoisen raportin voi avata.

#### 2.6.2 Hallintakäyttöliittymä

1. Pidä opiskelijan käyttöliittymä auki.
2. Paina yläpalkista hallintakäyttöliittymän ikonia ja tarkista, että hallintasivu aukeaa uuteen välilehteen.
3. Käy läpi kaikki hallintakäyttöliittymän sivut (luku 3) ja tarkista, että niiden sisältö näyttää samalta kuin aiemmin (ensimmäisessä asennuksessa tiedot täytetään).
4. Varmista, että *LLM (OpenAI)* -sivun testikutsut onnistuvat.

#### 2.6.3 Jälkitoimenpiteet

Tarkista lopuksi Azuren portaalista UIAppin ja ProcessingAppin *Log stream*, ettei siellä näy virhetilanteita tai LLM-kutsujen aikakatkaisuja.

## 3. Hallintakäyttöliittymä

### 3.1 Johdanto

Hallintakäyttöliittymä antaa sovelluksen pääkäyttäjälle keskitetyn paikan, jossa Aimon toiminta voidaan sovittaa oppilaitoksen tarpeisiin ilman koodimuutoksia. Kaikki muutokset tulevat voimaan välittömästi, ja ne kirjautuvat muutoshistoriaan jäljitettävyyttä varten.

Osa asetuksista tehdään hallintakäyttöliittymässä ja osa Azuressa:

| Asia | Missä |
| --- | --- |
| Kuka saa käyttää Aimoa, kuka on pääkäyttäjä | Entra ID: Enterprise App → Users and groups |
| Kielimallin deployment, alue ja kiintiö (TPM) | Azure AI Foundry |
| Kielimallin osoite, API-avain ja mallit | Hallinta → LLM (OpenAI) |
| Tutkinnot, osaamisalat ja profiilit | Hallinta → Tutkinnot |
| Värit, logot ja saavutettavuusseloste | Hallinta → Värit ja logo, Saavutettavuusseloste |
| Raportointirajapinnan API-avaimet | Hallinta → API-avaimet |
| Tilastot ja GDPR-tietopyynnöt | Hallinta → Tilastot, GDPR-tietopyyntö |
| Tietojen säilytysajat, hallinnan osoite, roolinimet | Azure: Container Appin ympäristömuuttujat (luku 2.4) |
| Tietokanta, verkko ja varmuuskopiot | Azure: PostgreSQL ja VNet |
| Lokit ja resurssiseuranta | Azure: Log stream, Azure Monitor (luku 2.3) |
| Uuden version asennus | Azure: Container Registry ja Container App (luku 4) |

Hallinta aukeaa joko suoraan osoitteesta `/hallinta` tai kätevimmin opiskelijan käyttöliittymän yläpalkista: pääkäyttäjälle näkyy siellä hallintaikoni ![hallintaikoni](kuvat/hallintaikoni.png), joka avaa hallintapaneelin uuteen välilehteen. Ikoni näytetään vain käyttäjille, joilla on pääkäyttäjärooli – muilta se on kokonaan piilotettu.

URL-polun etuliite on vaihdettavissa ympäristömuuttujalla `AIMO_ADMIN_PATH_PREFIX` (oletus `hallinta`).

### 3.2 Suojaus

Hallinta on suojattu pääkäyttäjäroolilla, jonka nimi on oletuksena `Admin` ja vaihdettavissa ympäristömuuttujalla `AIMO_ADMIN_ROLE` (arvon on vastattava täsmälleen Entra ID:n App Role -arvoa). Käyttäjä, jolla ei ole tätä roolia, ohjataan etusivulle, eikä hänelle paljasteta hallinnan olemassaoloa (404-tyylinen neutraali vaste). Käyttöliittymän kieli valitaan käyttäjän oman profiilin kieliasetuksen mukaan.

### 3.3 Toiminnot

#### 3.3.1 Tutkinnot

Hallitse Aimossa käytettäviä ammatillisia tutkintoja (perus-, ammatti- ja erikoisammattitutkinnot). Voit lisätä tutkintoja ePerusteista, rajata osaamisalat, tutkintonimikkeet ja tutkinnon osat, liittää toteuttamissuunnitelman (TOTSU) sekä hallita profiileja. Voit myös hakea päivitykset ePerusteista ja tarkastella muutoksia diff-näkymässä ennen käyttöönottoa.

**Jos tutkinto lakkaa toimimasta Aimon päivityksen jälkeen:** Joskus uusi Aimo-versio käsittelee tutkinnon perusteita eri tavalla kuin aiempi, vaikka perusteet eivät ole muuttuneet. Silloin poista tutkinto, lisää se uudelleen ePerusteista, rakenna profiilit uudelleen ja testaa haastattelu opiskelijan näkymässä. Yhden tutkinnon uudelleenrakennus vie tyypillisesti noin 10 minuuttia, kun profiilien rajaukset ovat tiedossa.

Vinkki: kirjaa jokaisen profiilin rajaukset (osaamisalat, tutkintonimikkeet ja tutkinnon osat) talteen, jotta profiilit on helppo rakentaa uudelleen.

Paikallisen toteutussuunnitelman (TOTSU) ja ePerusteiden muutokset haetaan sen sijaan tutkinnon päivitystoiminnolla, eikä tutkintoa tarvitse poistaa.

#### 3.3.2 LLM (OpenAI)

Hallitse OpenAI-yhteyttä ja malliasetuksia (endpoint, API-avain, chat- ja thinking-mallit, reasoning effort sekä aikakatkaisukerroin). Asetukset tallennetaan tietokantaan ja otetaan käyttöön välittömästi uusissa LLM-kutsuissa. Sivulla voi ajaa testikutsut, jotka käyttävät lomakkeen arvoja (myös tallentamattomia), joten muutoksia voi kokeilla ennen tallennusta.

#### 3.3.3 API-avaimet

Hallitse raportointirajapinnan API-avaimia: luo uusia, tarkastele käytössä olevia ja kumoa vanhoja. Luotu avain näytetään vain kerran luonnin yhteydessä, joten se on tallennettava heti turvalliseen paikkaan. Kumottu avain lakkaa toimimasta välittömästi, eikä toimintoa voi perua. Samalta sivulta löytyy ohjeistus rajapintojen käyttöön.

#### 3.3.4 Värit ja logo (teema)

Muokkaa palvelun ulkoasua: pääväri, yläpalkin värit, sivun taustaväri sekä logot ja raportin kuva. Värit annetaan muodossa `#rrggbb`, ja kuvat ladataan tiedostosta (kokorajat esim. logolle 512 kt, faviconille 100 kt). Tyhjäksi jätetty arvo palauttaa sisäänrakennetun oletuksen.

#### 3.3.5 Saavutettavuusseloste

Muokkaa palvelun saavutettavuusselostetta kielikohtaisesti (fi/sv/en). Sisältö näytetään opiskelijalle saavutettavuusseloste-linkin takaa, ja voit tarvittaessa palauttaa sisäänrakennetun mallipohjan. Sallitut HTML-tagit ovat rajattuja (mm. otsikot, listat, korostukset ja https- ja mailto-linkit).

#### 3.3.6 GDPR-tietopyyntö

Muodosta GDPR:n mukainen tietopyyntö syöttämällä käyttäjän tunniste (EntraOid tai käyttäjätunnus/UPN), jolloin Aimo kokoaa kyseisen käyttäjän tallennetut henkilötiedot. Raportti kattaa käyttäjän identiteetin, keskeneräisen istunnon, valmiin raportin ja aktiivisen istunnon haastatteluanalytiikan, ja sen voi ladata JSON-muodossa. Se ei sisällä pääkäyttäjätoimintojen lokeja eikä PDF-tiedostojen sisältöä, eikä se poista käyttäjän tietoja.

#### 3.3.7 Tilastot

Tarkastele aggregoituja käyttötilastoja: tutkintojen käyttäjämäärät, tutkintokohtaiset yhteenvedot ja anonyymit haastattelutiedot. Voit rajata tarkastelun aikavälillä sekä ladata tai kopioida tulokset JSON-muodossa. Tilastot eivät sisällä henkilötietoja, ja samat tiedot ovat saatavilla myös raportointirajapinnan kautta.

#### 3.3.8 Muutoshistoria

Tarkastele pääkäyttäjien tekemiä konfiguraatiomuutoksia: kuka muutti mitä ja milloin, sekä edellinen ja uusi arvo soveltuvin osin. Voit suodattaa kohdealueen (esim. tutkinnot, teema, API-avaimet) ja aikavälin mukaan sekä ladata lisää rivejä tarvittaessa.

## 4. Versiopäivitys

### 4.1 Johdanto

Uusi Aimo-versio julkaistaan GitHub-releasena, jonka kuvauksessa kerrotaan, mitä päivitys sisältää ja mitä se edellyttää. Tämä luku kuvaa yleisluonteisesti, miten konttikuvista asennetaan uusi versio.

Tarkista aina julkaisutiedotteesta, kumpaa päivitystapaa versio edellyttää:

- **Tavallinen päivitys** (yleisin): uudet konttikuvat viedään ACR:ään ja Container Appit vaihdetaan käyttämään niitä tämän luvun mukaisesti. Tiedot ja asetukset säilyvät.
- **Puhdas asennus:** vanha ympäristö poistetaan ja Aimo asennetaan alusta luvun 2 mukaan. Tätä tarvitaan vain, kun julkaisutiedote niin sanoo, esimerkiksi infrastruktuurin muuttuessa.

Puhtaassa asennuksessa tietokanta poistetaan ympäristön mukana, joten kaikki Aimoon tallennettu menetetään: tutkinnot ja profiilit, kielimallin asetukset ja API-avain, teema, saavutettavuusseloste, raportointirajapinnan API-avaimet, muutoshistoria sekä opiskelijoiden haastattelut, raportit ja tilastot. Tietoja ei siirretä vanhasta ympäristöstä uuteen. Ennen vanhan ympäristön poistoa:

- pyydä opiskelijoita viemään keskeneräiset haastattelut loppuun ja tallentamaan raporttinsa PDF:nä
- hae tilastot talteen raportointirajapinnan kautta (esim. Power BI)
- kirjaa ylös profiilien rajaukset ja muut hallintakäyttöliittymän asetukset (ks. luku 3.3.1).

Asennuksen jälkeen syötä kielimallin asetukset, lisää tutkinnot ja rakenna profiilit uudelleen, luo raportointirajapinnalle uudet API-avaimet ja päivitä ne Power BI:hin.

> **HUOM:** Azure ei vapauta kaikkia resurssinimiä heti poiston jälkeen. Poistettu Key Vault jää 90 päiväksi palautettavaan tilaan (soft delete), ja myös AI Foundry -resurssi jää palautettavaksi. Jos uusi asennus tehdään samalla `resourcePrefix`illä, phase 1 kaatuu nimen varaukseen. Ennen uutta asennusta joko tyhjennä poistetut resurssit lopullisesti (*Key vaults → Manage deleted vaults → Purge* ja *Azure AI Foundry → Manage deleted resources → Purge*) tai käytä uutta `resourcePrefix`iä. Lopullinen tyhjennys hävittää myös vaultin salaisuudet pysyvästi.

### 4.2 Siirto Azure Container Registryyn (ACR)

Aja ensin `az login` kuten luvussa 2.2.2. Vie sitten julkaisun konttikuvat ACR:ään samalla skriptillä kuin asennuksessa:

```powershell
.\push-to-acr.ps1 -AcrName <acr-nimi> -Release <tagi>
```

Varmista, että skriptin lopuksi tulostama tagi vastaa julkaisun tagia.

### 4.3 Container Appien päivitys

Päivitä molemmat Container Appit käyttämään uutta imagea:

- `ostubot-uiapp-<env>`
- `ostubot-processingapp-<env>`

Tämä onnistuu helpoiten Azuren portaalissa. Avaa kumpikin Container App erikseen ja mene kohtaan *Application → Containers*, välilehti *Properties*. Vaihda *Image tag* -kenttään edellisen skriptin tulostama tagi ja paina lopuksi *Save as a new revision*. Sovellus käynnistyy automaattisesti uudestaan uudella imagella.

> **HUOM:** Päivitä uusi tagi myös `ostubot.bicep`-tiedoston `containerTag`-muuttujaan. Muuten phase 2:n seuraava ajo (esim. asetusmuutoksen yhteydessä) palauttaa sovellukset vanhaan versioon.

### 4.4 Testaus

Testaa sovelluksen toimivuus kuten perusasennuksessa (luku 2.6). Avaa päivityksen jälkeen jokainen käytössä oleva tutkinto opiskelijan näkymässä. Jos tutkinto ei toimi, toimi luvun 3.3.1 ohjeen mukaan.
