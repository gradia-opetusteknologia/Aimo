/**
 * SPDX-License-Identifier: LGPL-3.0-or-later
 * Copyright (C) 2025-2026 Atostek Oy
 *
 * This file is part of Aimo.
 *
 * Aimo is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Lesser General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * Aimo is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with Aimo. If not, see
 * <https://www.gnu.org/licenses/>.
 */

import { createFileRoute } from "@tanstack/react-router";
import { vaadiApiAvain } from "../../../services/apiAvainAuth";

export const Route = createFileRoute("/api/external/openapi.json")({
  server: { handlers: { GET: (ctx) => loader(ctx) } },
});

const LOKALISOITU = {
  type: "object",
  nullable: true,
  additionalProperties: { type: "string" },
} as const;

const PROFIILI_PARAMETRI = {
  name: "profiiliId",
  in: "query",
  required: false,
  description:
    "Rajaa luvut yhden profiilin kautta tehtyihin haastatteluihin. Profiilin on kuuluttava tutkintoon; tunnisteet löytyvät tutkintolistan `profiilit`-kentästä.",
  schema: { type: "integer", minimum: 1 },
} as const;

const PROFIILI_OMINAISUUDET = {
  profiiliId: { type: "integer" },
  nimi: { ...LOKALISOITU, description: "Profiilin nykyinen nimi; null jos profiilia ei löydy." },
  poistettu: { type: "boolean" },
} as const;

const TUNNISTUSPERUSTE_KUVAUS =
  "Tunnistetuista arvioista (osaamista tai jonkin verran) ne, joissa raportin osakohtainen perustelu viittaa kyseiseen taustaan. Yksi arvio voi perustua useaan taustaan. Null yhteisille tutkinnon osille (sääntöpohjainen arvio ilman perusteluja) ja osille, joiden tunnistetuista arvioista tieto puuttuu kokonaan.";

const HAASTATTELU_PERUSTE_KUVAUS =
  "Tosi, jos vähintään yksi tunnistettu tutkinnon osa perusteltiin raportilla kyseisellä taustalla. Null, jos haastattelulle ei ole tallennettu tunnistusperusteita (ennen tiedon tallennusta tehdyt haastattelut).";

const AIKAVALI_PARAMETRIT = [
  {
    name: "alku",
    in: "query",
    required: false,
    description: "Aikavälin alku (YYYY-MM-DD), inklusiivinen.",
    schema: { type: "string", format: "date" },
  },
  {
    name: "loppu",
    in: "query",
    required: false,
    description: "Aikavälin loppu (YYYY-MM-DD), inklusiivinen.",
    schema: { type: "string", format: "date" },
  },
] as const;

const VIRHE_500 = {
  description: "Internal server error",
  content: {
    "application/json": {
      schema: {
        type: "object",
        properties: { error: { type: "string", example: "Internal server error" } },
      },
    },
  },
} as const;

const YHTEENVETO_SKEEMA = {
  type: "object",
  properties: {
    tutkintoId: { type: "integer" },
    nimi: LOKALISOITU,
    profiili: {
      type: "object",
      description:
        "Profiili, johon luvut on rajattu. Mukana vain, kun kutsussa on annettu `profiiliId`; ilman sitä luvuissa ovat kaikki haastattelut eikä kenttää ole.",
      properties: PROFIILI_OMINAISUUDET,
    },
    kayttajaMaarat: { type: "object" },
    tunnistettuOsaaminen: {
      type: "object",
      properties: {
        yhteensa: { type: "object" },
        tunnistustapaPuuttuu: {
          type: "integer",
          description:
            "Tunnistetut arviot (pl. yhteiset tutkinnon osat) haastatteluista, joille tunnistusperustetta ei ole tallennettu (ennen tiedon tallennusta tehdyt haastattelut).",
        },
      },
    },
    tutkinnonOsat: {
      type: "array",
      description:
        "Tutkinnon osat raportin järjestyksessä: ryhmittäin (pakolliset, osaamisalan pakolliset osaamisaloittain, valinnaiset, yhteiset, muut) ja ryhmän sisällä tutkinnon rakenteen mukaan.",
      items: {
        type: "object",
        properties: {
          tutkinnonOsaId: { type: "integer" },
          nimi: LOKALISOITU,
          ryhma: {
            type: "string",
            enum: ["pakollinen", "osaamisala_pakollinen", "valinnainen", "yto", "muu"],
            description:
              "Ryhmä tutkinnon rakenteessa. `muu` = paikallinen osa tai osa, jota ei löydy perusteen rakenteesta.",
          },
          osaamisalaKoodi: {
            type: "string",
            nullable: true,
            description: "Täytetty vain ryhmälle osaamisala_pakollinen.",
          },
          osaamisalaNimi: LOKALISOITU,
          osaamista: { type: "integer" },
          jonkinVerranOsaamista: { type: "integer" },
          eiTunnistettu: { type: "integer" },
          tunnistettuTyokokemuksella: {
            type: "integer",
            nullable: true,
            description: TUNNISTUSPERUSTE_KUVAUS,
          },
          tunnistettuOpinnoilla: {
            type: "integer",
            nullable: true,
            description: TUNNISTUSPERUSTE_KUVAUS,
          },
          tunnistettuHarrastuksilla: {
            type: "integer",
            nullable: true,
            description: TUNNISTUSPERUSTE_KUVAUS,
          },
          tunnistustapaTiedossa: {
            type: "integer",
            description: "Monestako tunnistetusta arviosta tunnistusperuste on tallennettu.",
          },
        },
      },
    },
    opiskelijoidenTaustatiedot: { type: "object" },
  },
} as const;

async function loader({ request }: { request: Request }) {
  const valtuutusVirhe = await vaadiApiAvain(request);
  if (valtuutusVirhe) return valtuutusVirhe;
  return new Response(
    JSON.stringify({
      openapi: "3.0.0",
      info: {
        title: "Aimo raportointirajapinta",
        version: "1.0.0",
        description:
          "Aggregoidut, anonyymit käyttötilastot. Vaatii voimassa olevan API-avaimen, joka toimitetaan otsakkeessa `Authorization: Bearer <key>` tai `X-API-Key: <key>`. Julkinen pääteosoite on `/api/raportointi/*` (UIApp); polut alla vastaavat suhteellisia resursseja.",
      },
      security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
      components: {
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer" },
          apiKeyAuth: { type: "apiKey", in: "header", name: "X-API-Key" },
        },
        responses: {
          Unauthorized: {
            description: "API-avain puuttuu tai on virheellinen",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { error: { type: "string", example: "Unauthorized" } },
                },
              },
            },
          },
        },
      },
      paths: {
        "/api/external/statistiikat/tutkinnot": {
          get: {
            summary: "Hae lista tutkinnoista joille on statistiikkaa",
            responses: {
              "401": { $ref: "#/components/responses/Unauthorized" },
              "200": {
                description: "Lista tutkintoId-arvoista",
                content: {
                  "application/json": {
                    schema: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          tutkintoId: { type: "integer" },
                          nimi: LOKALISOITU,
                          diaarinumero: {
                            type: "string",
                            nullable: true,
                            example: "OPH-4394-2023",
                          },
                          haastatteluita: { type: "integer" },
                          profiilit: {
                            type: "array",
                            description:
                              "Profiilit, joiden kautta on valmiita haastatteluja (profiiliId-rajausta varten).",
                            items: {
                              type: "object",
                              properties: {
                                ...PROFIILI_OMINAISUUDET,
                                haastatteluita: { type: "integer" },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
              "500": {
                description: "Internal server error",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: { type: "string", example: "Internal server error" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        "/api/external/statistiikat/yhteenveto/{tutkintoId}": {
          get: {
            summary: "Hae tutkinnon tilastot",
            parameters: [
              {
                name: "tutkintoId",
                in: "path",
                required: true,
                schema: { type: "integer" },
              },
              {
                name: "alku",
                in: "query",
                required: false,
                description: "Aikavälin alku (YYYY-MM-DD), inklusiivinen.",
                schema: { type: "string", format: "date" },
              },
              {
                name: "loppu",
                in: "query",
                required: false,
                description: "Aikavälin loppu (YYYY-MM-DD), inklusiivinen.",
                schema: { type: "string", format: "date" },
              },
              PROFIILI_PARAMETRI,
            ],
            responses: {
              "401": { $ref: "#/components/responses/Unauthorized" },
              "200": {
                description: "Tutkinnon tilastotiedot (tyhjä aikaväli palauttaa nollatilaston)",
                content: { "application/json": { schema: YHTEENVETO_SKEEMA } },
              },
              "400": {
                description:
                  "Virheellinen tai tuntematon tutkintoId (väärä muoto tai tutkintoa ei löydy raportointidatasta), virheellinen aikaväli tai profiiliId, joka ei kuulu tutkintoon",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: { type: "string", example: "Invalid tutkintoId" },
                      },
                    },
                  },
                },
              },
              "500": {
                description: "Internal server error",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: { type: "string", example: "Internal server error" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        "/api/external/statistiikat/yhteenvedot": {
          get: {
            summary: "Hae kaikkien tutkintojen tilastot",
            description:
              "Palauttaa tutkintolistan jokaisen tutkinnon yhteenvedon samassa muodossa kuin `yhteenveto/{tutkintoId}` ja samassa järjestyksessä kuin tutkintolista. Profiilirajausta ei tueta, joten luvuissa ovat kaikki haastattelut eikä vastauksessa ole `profiili`-kenttää.",
            parameters: AIKAVALI_PARAMETRIT,
            responses: {
              "401": { $ref: "#/components/responses/Unauthorized" },
              "200": {
                description: "Tutkintojen tilastotiedot (tyhjä lista, jos dataa ei ole)",
                content: {
                  "application/json": { schema: { type: "array", items: YHTEENVETO_SKEEMA } },
                },
              },
              "400": {
                description: "Virheellinen aikaväli",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: {
                          type: "string",
                          example: "Virheellinen aikaväli (odotettu muoto YYYY-MM-DD)",
                        },
                      },
                    },
                  },
                },
              },
              "500": VIRHE_500,
            },
          },
        },
        "/api/external/statistiikat/haastattelut/{tutkintoId}": {
          get: {
            summary: "Hae tutkinnon haastattelutiedot",
            parameters: [
              {
                name: "tutkintoId",
                in: "path",
                required: true,
                schema: { type: "integer" },
              },
              {
                name: "alku",
                in: "query",
                required: false,
                description: "Aikavälin alku (YYYY-MM-DD), inklusiivinen.",
                schema: { type: "string", format: "date" },
              },
              {
                name: "loppu",
                in: "query",
                required: false,
                description: "Aikavälin loppu (YYYY-MM-DD), inklusiivinen.",
                schema: { type: "string", format: "date" },
              },
              PROFIILI_PARAMETRI,
            ],
            responses: {
              "401": { $ref: "#/components/responses/Unauthorized" },
              "200": {
                description:
                  "Lista haastatteluista ja niiden tiedoista (tyhjä lista jos aikavälillä ei dataa)",
                content: {
                  "application/json": {
                    schema: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          id: { type: "integer" },
                          pvm: { type: "string", format: "date", example: "2026-02-25" },
                          tutkintoId: { type: "integer" },
                          profiiliId: {
                            type: "integer",
                            nullable: true,
                            description:
                              "Profiili, jonka kautta haastattelu tehtiin. Profiilin nimi ja muut tiedot löytyvät tutkintolistan kentästä `profiilit` samalla tunnisteella. `null` ennen profiilien käyttöönottoa tehdyillä haastatteluilla.",
                          },
                          osaamisalaKoodi: {
                            type: "string",
                            nullable: true,
                            description:
                              "Opiskelijan valitseman osaamisalan koodi. `null`, jos tutkinnossa ei ole osaamisaloja tai osaamisalaa ei valittu.",
                          },
                          osaamisalaNimi: {
                            ...LOKALISOITU,
                            description:
                              "Osaamisalan nimi kielittäin. `null`, jos osaamisalaa ei ole tai nimeä ei löydy.",
                          },
                          peruskouluVuosi: { type: "integer", nullable: true },
                          ammatillinenVuosi: { type: "integer", nullable: true },
                          ammatillinenKesken: { type: "boolean" },
                          lukioVuosi: { type: "integer", nullable: true },
                          lukioKesken: { type: "boolean" },
                          korkeakouluVuosi: { type: "integer", nullable: true },
                          korkeakouluKesken: { type: "boolean" },
                          ulkomaanOpinnot: { type: "boolean" },
                          tyokokemusVuosia: { type: "integer", nullable: true },
                          osatOsaamista: { type: "array", items: { type: "integer" } },
                          osatJonkinVerran: { type: "array", items: { type: "integer" } },
                          osatEiTunnistettu: { type: "array", items: { type: "integer" } },
                          tunnistettuTyokokemuksella: {
                            type: "boolean",
                            nullable: true,
                            description: HAASTATTELU_PERUSTE_KUVAUS,
                          },
                          tunnistettuOpinnoilla: {
                            type: "boolean",
                            nullable: true,
                            description: HAASTATTELU_PERUSTE_KUVAUS,
                          },
                          tunnistettuHarrastuksilla: {
                            type: "boolean",
                            nullable: true,
                            description: HAASTATTELU_PERUSTE_KUVAUS,
                          },
                          kieli: { type: "string", enum: ["fi", "sv", "en"], example: "fi" },
                          muuOsaaminen: { type: "boolean" },
                        },
                      },
                    },
                  },
                },
              },
              "400": {
                description:
                  "Virheellinen tai tuntematon tutkintoId (väärä muoto tai tutkintoa ei löydy raportointidatasta), virheellinen aikaväli tai profiiliId, joka ei kuulu tutkintoon",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: { type: "string", example: "Invalid tutkintoId" },
                      },
                    },
                  },
                },
              },
              "500": {
                description: "Internal server error",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: { type: "string", example: "Internal server error" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}
