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

export async function loader() {
  return new Response(
    JSON.stringify({
      openapi: "3.0.0",
      info: {
        title: "Internal API",
        version: "1.0.0",
      },
      paths: {
        "/api/internal/tarkistaOpiskelija": {
          post: {
            summary: "Tarkista ja validoi opiskelijaprofiili",
            description: "Placeholder: validoi rungon OpiskelijaProfiili-muotoon ja palauttaa sen.",
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    description: "OpiskelijaProfiili",
                    additionalProperties: true,
                  },
                },
              },
            },
            responses: {
              "200": {
                description: "Validi OpiskelijaProfiili palautettu",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      description: "OpiskelijaProfiili",
                      additionalProperties: true,
                    },
                  },
                },
              },
              "400": {
                description: "Virheellinen profiili",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                  },
                },
              },
            },
          },
        },
        "/api/internal/kayttajanViesti": {
          post: {
            summary: "Vastaanota käyttäjän viesti ja tuota seuraava kysymys",
            parameters: [
              { name: "X-Thread-Id", in: "header", required: true, schema: { type: "string" } },
            ],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      viesti: {
                        type: "object",
                        properties: {
                          createdAt: { type: "string", format: "date-time" },
                          role: { type: "string", enum: ["user"] },
                          viesti: { type: "string" },
                        },
                        required: ["role", "viesti"],
                      },
                    },
                    required: ["viesti"],
                  },
                },
              },
            },
            responses: {
              "200": {
                description: "Onnistunut, palauttaa seuraavan kysymyksen",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        viestit: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              id: { type: "string" },
                              date: { type: "string", format: "date-time" },
                              role: { type: "string", enum: ["assistant"] },
                              aihe: { type: "string" },
                              viesti: { type: "string" },
                              status: {
                                type: "string",
                                enum: [
                                  "jatka",
                                  "uusi_aihe",
                                  "loppu",
                                  "virhe",
                                  "vastaus",
                                  "lisatieto",
                                ],
                              },
                            },
                            required: ["id", "date", "role", "viesti", "status"],
                          },
                        },
                        vastauksenAnalyysi: {
                          type: "object",
                          properties: {
                            intentio: {
                              type: "string",
                              enum: [
                                "ohita_kysymys",
                                "seuraava_aihe",
                                "kysymykseen_vastattu",
                                "tarvitaan_jatkokysymys",
                                "kayttajan_viesti_hylatty",
                                "lopeta_haastattelu",
                                "kayttajan_kysymys_botille",
                              ],
                            },
                            analyysi: { type: "string" },
                            aihe: { type: "string" },
                            seuraavaToiminto: {
                              type: "string",
                              enum: ["esita_jatkokysymys", "esita_uusi", "seuraava_aihe", "ei_toimintoa"],
                            },
                          },
                          required: ["intentio", "analyysi"],
                        },
                      },
                      required: ["viestit"],
                    },
                  },
                },
              },
            },
          },
        },
        "/api/internal/aloitaAihe": {
          post: {
            summary: "Muodosta ensimmäinen (tai seuraava) kysymys ilman uutta suunnitelmaa",
            parameters: [
              { name: "X-Thread-Id", in: "header", required: true, schema: { type: "string" } },
            ],
            requestBody: {
              required: false,
            },
            responses: {
              "200": {
                description: "Onnistunut, palauttaa uuden kysymyksen",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        viestit: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              id: { type: "string" },
                              date: { type: "string", format: "date-time" },
                              role: { type: "string", enum: ["assistant"] },
                              aihe: { type: "string" },
                              viesti: { type: "string" },
                              status: {
                                type: "string",
                                enum: [
                                  "jatka",
                                  "uusi_aihe",
                                  "loppu",
                                  "virhe",
                                  "vastaus",
                                  "lisatieto",
                                ],
                              },
                            },
                            required: ["id", "date", "role", "viesti", "status"],
                          },
                        },
                      },
                      required: ["viestit"],
                    },
                  },
                },
              },
            },
          },
        },
        "/api/internal/raportti": {
          post: {
            summary: "Suorita Raportti-solmu valitussa sessiossa",
            description:
              "Ajaa LangGraphin ja tuottaa raportin, jos sessio on valmis. Jos thread_id puuttuu, luodaan uusi sessio.",
            parameters: [
              {
                name: "X-Thread-Id",
                in: "header",
                required: false,
                schema: { type: "string" },
                description: "Valinnainen olemassa oleva session/thread tunniste",
              },
            ],
            requestBody: {
              required: false,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { thread_id: { type: "string" } },
                  },
                },
              },
            },
            responses: {
              "200": {
                description: "Onnistunut suoritus",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        thread_id: { type: "string" },
                        luotu: { type: "boolean" },
                        state: { type: "object", additionalProperties: true },
                      },
                      required: ["thread_id", "luotu", "state"],
                    },
                  },
                },
              },
            },
          },
        },
        "/api/internal/aloitaHaastattelu": {
          post: {
            summary: "Luo tai käyttää haastattelusession (LangGraph thread)",
            description:
              "Palauttaa thread_id:n. Jos et anna thread_id:tä (bodyssä tai X-Thread-Id -otsikossa), luodaan uusi. Jos thread_id on annettu mutta se on jo olemassa, palautetaan virhe.",
            parameters: [
              {
                name: "X-Thread-Id",
                in: "header",
                required: false,
                schema: { type: "string" },
                description: "Valinnainen olemassa oleva session/thread tunniste",
              },
            ],
            requestBody: {
              required: false,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      thread_id: { type: "string" },
                      kieli: { type: "string", enum: ["fi", "sv", "en"] },
                      tutkinto_id: { type: "string" },
                      opiskelijaProfiili: {
                        type: "object",
                        properties: {
                          opinnot: {
                            type: "object",
                            properties: {
                              perusKoulu: {
                                type: "object",
                                properties: {
                                  status: {
                                    type: "string",
                                    enum: ["valmistunut", "osittain_tai_epavarma", "ei_kaynyt"],
                                  },
                                  valmistumisvuosi: { type: ["integer", "null"] },
                                  liittyyTutkintoon: {
                                    type: "string",
                                    enum: ["liittyy", "saattaa_liittya", "ei_liity"],
                                    default: "ei_liity",
                                  },
                                },
                                required: ["status"],
                              },
                              koulutukset: {
                                type: "array",
                                items: {
                                  type: "object",
                                  properties: {
                                    tyyppi: {
                                      type: "string",
                                      enum: [
                                        "ammatillinenKoulutus",
                                        "lukio",
                                        "ammattikorkeakoulu",
                                        "yliopisto",
                                        "muu",
                                      ],
                                    },
                                    tutkintoTaiPaaine: { type: "string" },
                                    ammattiTutkinnonAste: {
                                      type: "string",
                                      enum: [
                                        "perustutkinto",
                                        "ammattitutkinto",
                                        "erikoisammattitutkinto",
                                      ],
                                      nullable: true,
                                    },
                                    valmistui: { type: "boolean" },
                                    valmistumisvuosi: { type: ["integer", "null"] },
                                    aloittamisvuosi: { type: ["integer", "null"] },
                                    lopettamisvuosi: { type: ["integer", "null"] },
                                    suorituksenOsuus: {
                                      type: ["string", "null"],
                                      enum: ["alle_puolet", "noin_puolet", "yli_puolet", null],
                                    },
                                    kuvaus: { type: "string", nullable: true },
                                    liittyyTutkintoon: {
                                      type: "string",
                                      enum: ["liittyy", "saattaa_liittya", "ei_liity"],
                                      default: "ei_liity",
                                    },
                                  },
                                  required: ["tyyppi"],
                                  additionalProperties: true,
                                },
                              },
                              luvatJaKortit: {
                                type: "object",
                                properties: {
                                  items: {
                                    type: "array",
                                    items: {
                                      type: "object",
                                      properties: {
                                        id: {
                                          type: "string",
                                          enum: [
                                            "anniskelupassi",
                                            "ensiaputodistus_ea1",
                                            "ensiaputodistus_ea2",
                                            "hygieniapassi",
                                            "ikarajapassi",
                                            "jarjestyksenvalvojakortti",
                                            "tulityokortti",
                                            "tyoturvallisuuskortti",
                                            "muu",
                                          ],
                                        },
                                        kuvaus: { type: "string" },
                                      },
                                      required: ["id"],
                                      additionalProperties: false,
                                    },
                                    default: [],
                                  },
                                },
                                required: ["items"],
                              },
                            },
                            required: ["koulutukset", "luvatJaKortit", "perusKoulu"],
                          },
                          tyokokemus: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                tehtava: { type: "string" },
                                tyonantaja: { type: "string" },
                                alkuKuukausi: { type: ["integer", "null"] },
                                alkuVuosi: { type: ["integer", "null"] },
                                loppuKuukausi: { type: ["integer", "null"] },
                                loppuVuosi: { type: ["integer", "null"] },
                                liittyyTutkintoon: {
                                  type: "string",
                                  enum: ["liittyy", "saattaa_liittya", "ei_liity"],
                                  default: "ei_liity",
                                },
                              },
                              required: ["tehtava", "tyonantaja", "alkuKuukausi", "alkuVuosi"],
                            },
                          },
                          opinnotUlkomailla: {
                            type: "object",
                            properties: {
                              suorittanut: { type: "boolean" },
                              opinnot: {
                                type: "array",
                                items: {
                                  type: "object",
                                  properties: {
                                    tyyppi: {
                                      type: "string",
                                      enum: [
                                        "lukioVastaava",
                                        "ammatillinenVastaava",
                                        "ammattikorkeaVastaava",
                                        "yliopistoVastaava",
                                        "muu",
                                      ],
                                    },
                                    kuvaus: { type: "string" },
                                  },
                                  required: ["tyyppi", "kuvaus"],
                                },
                              },
                              liittyyTutkintoon: {
                                type: "string",
                                enum: ["liittyy", "saattaa_liittya", "ei_liity"],
                                default: "ei_liity",
                              },
                            },
                            required: ["suorittanut"],
                          },
                        },
                        required: ["opinnot", "opinnotUlkomailla", "tyokokemus"],
                      },
                    },
                    required: ["kieli", "tutkinto_id", "opiskelijaProfiili"],
                  },
                },
              },
            },
            responses: {
              "201": {
                description: "Luotu uusi thread",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        thread_id: { type: "string" },
                        luotu: { type: "boolean" },
                        viestit: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              id: { type: "string" },
                              date: { type: "string", format: "date-time" },
                              role: { type: "string", enum: ["assistant"] },
                              aihe: { type: "string" },
                              viesti: { type: "string" },
                              status: {
                                type: "string",
                                enum: ["jatka", "uusi_aihe", "loppu", "virhe"],
                              },
                            },
                            required: ["id", "date", "role", "viesti", "status"],
                          },
                        },
                      },
                      required: ["thread_id", "luotu", "viestit"],
                    },
                  },
                },
              },
              "409": {
                description: "Thread already exists",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: { type: "string" },
                      },
                      required: ["error"],
                    },
                  },
                },
              },
            },
          },
        },
        "/api/internal/haastatteluHistoria": {
          get: {
            summary: "Palauta haastattelun viestihistoria",
            parameters: [
              { name: "X-Thread-Id", in: "header", required: true, schema: { type: "string" } },
            ],
            responses: {
              "200": {
                description: "Onnistunut vastaus",
                content: {
                  "application/json": {
                    schema: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          id: { type: "string" },
                          date: { type: "string", format: "date-time" },
                          role: { type: "string", enum: ["assistant", "user", "system"] },
                          aihe: { type: "string" },
                          viesti: { type: "string" },
                          status: {
                            type: "string",
                            enum: ["jatka", "uusi_aihe", "loppu", "virhe"],
                          },
                        },
                        required: ["id", "date", "role", "viesti"],
                      },
                    },
                  },
                },
              },
            },
          },
        },
        "/api/internal/tutkinnot/{kieli}": {
          get: {
            summary: "Listaa tutkinnot annetulla kielellä",
            parameters: [
              {
                name: "kieli",
                in: "path",
                required: true,
                schema: { type: "string", enum: ["fi", "sv", "en"] },
                description: "Kielikoodi (fi, sv, en)",
              },
            ],
            responses: {
              "200": {
                description: "Onnistunut vastaus",
                content: {
                  "application/json": {
                    schema: {
                      type: "array",
                      items: { $ref: "#/components/schemas/Tutkinto" },
                    },
                  },
                },
              },
              "400": {
                description: "Invalid language or missing locale",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                  },
                },
              },
              "500": {
                description: "Palvelinvirhe",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Tutkinto: {
            type: "object",
            properties: {
              id: { type: "integer", nullable: true },
              nimi: { type: "string" },
              tutkintonimikkeet: {
                type: "array",
                items: { $ref: "#/components/schemas/Tutkintonimike" },
              },
            },
            required: ["nimi", "tutkintonimikkeet"],
          },
          Tutkintonimike: {
            type: "object",
            properties: {
              nimi: { type: "string" },
            },
            required: ["nimi"],
          },
          Error: {
            type: "object",
            properties: {
              error: { type: "string" },
              field: { type: "string" },
              lang: { type: "string" },
              available: { type: "array", items: { type: "string" } },
            },
            required: ["error"],
            additionalProperties: true,
          },
        },
      },
    }),
    {
      headers: {
        "Content-Type": "application/json",
      },
    },
  );
}
