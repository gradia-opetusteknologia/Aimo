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

import { describe, expect, it } from "vitest";
import { sanitizeChatHtml, sanitizeViestit } from "../../server/sanitizeChatHtml";

describe("sanitizeChatHtml (assistentin viesti-HTML)", () => {
  it("säilyttää sallitut muotoilutagit", () => {
    const html = "<p>Hei <strong>maailma</strong></p><ul><li>kohta</li></ul>";
    expect(sanitizeChatHtml(html)).toBe(html);
  });

  it("poistaa <script>-tagin kokonaan", () => {
    expect(sanitizeChatHtml("<p>ok</p><script>alert(1)</script>")).toBe("<p>ok</p>");
  });

  it("poistaa linkit mutta säilyttää linkin tekstin (ei klikattavia linkkejä)", () => {
    const out = sanitizeChatHtml('<p>Katso <a href="https://evil.example">tästä</a></p>');
    expect(out).not.toContain("<a");
    expect(out).not.toContain("href");
    expect(out).toContain("tästä");
  });

  it("poistaa tapahtumakäsittelijät ja vaaralliset attribuutit", () => {
    const out = sanitizeChatHtml('<p onclick="steal()" style="x">teksti</p>');
    expect(out).toBe("<p>teksti</p>");
  });

  it("poistaa <img onerror>-injektion", () => {
    expect(sanitizeChatHtml("<img src=x onerror=alert(1)>teksti")).toBe("teksti");
  });

  it("tyhjä tai ei-merkkijono palautuu tyhjänä", () => {
    expect(sanitizeChatHtml("")).toBe("");
    expect(sanitizeChatHtml("   ")).toBe("");
    expect(sanitizeChatHtml(undefined as unknown as string)).toBe("");
  });
});

describe("sanitizeViestit", () => {
  it("sanitoi vain assistant-roolin viestit, käyttäjän viesti jää koskemattomaksi", () => {
    const viestit = [
      { id: "1", role: "user", viesti: '<a href="x">käyttäjän teksti</a>' },
      { id: "2", role: "assistant", viesti: '<p>vastaus <a href="https://x">linkki</a></p>' },
    ];
    const out = sanitizeViestit(viestit);
    // Käyttäjän viesti säilyy ennallaan (renderöidään tekstinä, ei HTML:nä).
    expect(out[0].viesti).toBe('<a href="x">käyttäjän teksti</a>');
    // Assistentin viestistä linkki on poistettu.
    expect(out[1].viesti).not.toContain("<a");
    expect(out[1].viesti).toContain("linkki");
  });
});

describe("haastattelu-flow: viestilistan sanitointi (regressio)", () => {
  // Vastaa UIApp:n serverFn:ien (aloitaAihe/kayttajanViesti/haastatteluHistoria)
  // palauttamaa viestilistaa: botin (assistant) HTML sanitoidaan, käyttäjän
  // tekstit kulkevat muuttumattomina (renderöidään tekstinä, ei HTML:nä).
  it("sanitoi botin kysymykset/vastaukset ja säilyttää käyttäjän tekstit byte-identtisinä", () => {
    const käyttäjänTerveysteksti =
      "Minulla on ADHD ja syön lääkitystä, mutta hoidin silti reklamaation hyvin.";
    const viestit = [
      {
        id: "q1",
        role: "assistant",
        viesti: "<p>Kerro tilanteesta, jossa autoit <strong>haastavaa</strong> asiakasta.</p>",
      },
      {
        id: "a1",
        role: "user",
        viesti: "Työskentelin kassalla ja 1 < 2 kuten <ei tagi> tämä.",
      },
      {
        id: "q2",
        role: "assistant",
        // Prompt-injektio: phishing-linkki + skripti + tapahtumakäsittelijä.
        viesti:
          '<p>Hienoa!</p><a href="https://evil.example">klikkaa tästä</a><script>steal()</script><p onclick="x()">jatka</p>',
      },
      { id: "a2", role: "user", viesti: käyttäjänTerveysteksti },
    ];

    const out = sanitizeViestit(viestit);

    // Botin sallittu muotoilu säilyy.
    expect(out[0].viesti).toBe(
      "<p>Kerro tilanteesta, jossa autoit <strong>haastavaa</strong> asiakasta.</p>",
    );
    // Botin injektoima linkki/skripti/handler poistettu, tekstit säilytetty.
    expect(out[2].viesti).not.toContain("<a");
    expect(out[2].viesti).not.toContain("href");
    expect(out[2].viesti).not.toContain("<script");
    expect(out[2].viesti).not.toContain("onclick");
    expect(out[2].viesti).toContain("klikkaa tästä");
    expect(out[2].viesti).toContain("<p>jatka</p>");

    // Käyttäjän viestit (myös terveystietoja sisältävä) jäävät muuttumattomiksi.
    expect(out[1].viesti).toBe("Työskentelin kassalla ja 1 < 2 kuten <ei tagi> tämä.");
    expect(out[3].viesti).toBe(käyttäjänTerveysteksti);
  });
});
