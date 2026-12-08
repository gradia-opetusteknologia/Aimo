# Jaetut mallit

Tämä paketti sisältää jaetut TypeScript-mallit ja Zod-skeemat OSTU MVP -projektille. Malleja käytetään sekä ProcessingApp- että UIApp-sovelluksissa tyyppiturvallisuuden ja johdonmukaisuuden varmistamiseksi.

## Rakenne

- `esitiedot.ts` - Esitiedot-mallit (taustatiedot)
- `haastattelu.ts` - Haastatteluun liittyvät mallit (opiskelijaprofiilit, viestit, haastattelusessiot)
- `tutkinnot.ts` - Tutkinto-mallit
- `common.ts` - Yhteiset vastausmallit, virheenkäsittely ja apu-tyypit
- `language.ts` - `Kieli`-enum (fi, sv, en)
- muut tiedostot (`istunto.ts`, `kayttaja.ts`, `raportit.ts`, `tilastot.ts`, `teema.ts`,
  `llmAsetukset.ts`, `apiAvaimet.ts` ym.) - hallintanäkymän, raportoinnin ja istuntojen mallit

Kaikki mallit viedään `index.ts`:n kautta.

## Käyttö

### Mallien import

```typescript
import { 
  AloitaHaastatteluRequest, 
  OpiskelijaProfiili, 
  Viesti,
  ErrorResponse 
} from '@ostu/models';
```

### Validointi Zodilla

```typescript
import { AloitaHaastatteluRequest } from '@ostu/models';
import { logger } from '@ostu/utils';

// Validoi saapuva pyyntö
const result = AloitaHaastatteluRequest.safeParse(requestBody);
if (!result.success) {
  // Käsittele validointivirheet
  logger.error(result.error);
  return new Response(JSON.stringify({ error: 'Invalid request data' }), { status: 400 });
}

// Käytä validoitua dataa
const validatedData = result.data;
```

## Mallien yleiskatsaus

### Haastattelu-mallit (`haastattelu.ts`)

- **OpiskelijaProfiili** - Opiskelijan profiili: koulutus, työkokemus ja harrastukset
- **Viesti** - Keskusteluviestit rooleineen (rooli), aiheineen (aihe) ja tiloineen (tila)
- **AloitaHaastatteluRequest/Response** - Haastattelun aloittamisen API-mallit
- **VastaaKysymykseenRequest/Response** - Kysymykseen vastaamisen API-mallit
- **RaporttiRequest/Response** - Raportin muodostamisen API-mallit

### Tutkinto-mallit (`tutkinnot.ts`)

- **Tutkinto** - Tutkinnon tiedot
- **Tutkintonimike** - Tutkintonimikkeet
- **TutkinnotResponse** - Tutkintolistauksen vastausmalli

### Yhteiset mallit (`common.ts`)

- **ErrorResponse** - Vakiomuotoinen virhevastaus
- **Pagination** - Sivutusmetatiedot
- **ApiStatus** - API-vastauksen tila-enum
- **Timestamp** - Yhteiset aikaleimakentät

## Kielituki

Kaikki mallit tukevat suomea (fi), ruotsia (sv) ja englantia (en) `Kieli`-enumin kautta.

## Buildaus

Jaetut paketit rakennetaan yhdessä `shared/`-kansiosta:

```bash
cd shared && bun install && bun run build
```

Tämä kääntää TypeScriptin JavaScriptiksi `dist/`-hakemistoon. Aja build aina skeemamuutoksen
jälkeen, jotta sovellukset näkevät muutoksen.

## Kehitys

```bash
bun run watch
```

Tämä seuraa muutoksia ja buildaa automaattisesti kehityksen aikana.
