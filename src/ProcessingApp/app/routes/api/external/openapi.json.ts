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
        title: "Ulkoiset statistiikkarajapinnat",
        version: "1.0.0",
      },
      paths: {
        "/api/external/statistiikat/tutkinnot": {
          get: {
            summary: "Hae lista tutkinnoista joille on statistiikkaa",
            responses: {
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
                          haastatteluita: { type: "integer" },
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
            ],
            responses: {
              "200": {
                description: "Tutkinnon tilastotiedot",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        tutkintoId: { type: "integer" },
                        kayttajaMaarat: { type: "object" },
                        tunnistettuOsaaminen: { type: "object" },
                        tutkinnonOsat: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              tutkinnonOsaId: { type: "integer" },
                              osaamista: { type: "integer" },
                              jonkinVerranOsaamista: { type: "integer" },
                              eiTunnistettu: { type: "integer" },
                              tunnistettuTyokokemuksella: { type: "integer" },
                              tunnistettuKoulutuksella: { type: "integer" },
                              tunnistettuMuulla: { type: "integer" },
                            },
                          },
                        },
                        opiskelijoidenTaustatiedot: { type: "object" },
                      },
                    },
                  },
                },
              },
              "400": {
                description: "Invalid tutkintoId",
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
              "404": {
                description: "Tutkintoa ei löytynyt tai siihen ei ole vielä haastatteluja",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: {
                          type: "string",
                          example: "Tutkintoa ei löytynyt tai siihen ei ole vielä haastatteluja",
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
            ],
            responses: {
              "200": {
                description: "Lista haastatteluista ja niiden tiedoista",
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
                          tunnistettuTyokokemuksella: { type: "boolean" },
                          tunnistettuKoulutuksella: { type: "boolean" },
                          tunnistettuMuulla: { type: "boolean" },
                          kieli: { type: "string", enum: ["fi", "sv", "en"], example: "fi" },
                          muuOsaaminen: { type: "boolean" },
                        },
                      },
                    },
                  },
                },
              },
              "400": {
                description: "Invalid tutkintoId",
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
              "404": {
                description: "Tutkintoa ei löytynyt tai siihen ei ole vielä valmiita haastatteluja",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        error: {
                          type: "string",
                          example:
                            "Tutkintoa ei löytynyt tai siihen ei ole vielä valmiita haastatteluja",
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
      },
    }),
    {
      headers: {
        "Content-Type": "application/json",
      },
    },
  );
}
