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

import { z } from "zod";

/**
 * Saavutettavuusselosteen sisältö kielikohtaisina HTML-merkkijonoina (fi/sv/en).
 * Tyhjä merkkijono on sallittu: tyhjäksi jätetty kieli käyttäytyy kuin
 * mukautettua selostetta ei olisi. Sisältö on jo sanitoitua HTML:ää
 * (`UIApp/server/saavutettavuusseloste.ts` -> `sanitizeAccessibilityHtml`).
 */
export const Saavutettavuusseloste = z.object({
  fi: z.string(),
  sv: z.string(),
  en: z.string(),
});
export type Saavutettavuusseloste = z.infer<typeof Saavutettavuusseloste>;

/**
 * Sisäänrakennettu oletus-/mallipohja saavutettavuusselosteelle. Käytetään
 * kahdessa paikassa:
 *  - ProcessingApp siementää tällä `saavutettavuusseloste`-taulun ensimmäisellä
 *    käynnistyksellä tyhjään tietokantaan.
 *  - UIAppin hallintanäkymän "Palauta mallipohja" -painike lataa tämän
 *    sisällön muokkauskenttiin (ei tallenneta ennen "Tallenna").
 *
 * Sisältö on jo sanitointisääntöjen mukaista (sallitut tagit/attribuutit), joten
 * se voidaan tallentaa sellaisenaan.
 */
export const DEFAULT_ACCESSIBILITY_STATEMENT: Saavutettavuusseloste = {
  fi: `<h1>OSTU-palvelun saavutettavuusseloste</h1>
<p>Seloste on laadittu 5.3.2026.</p>
<p>Seloste on päivitetty [oppilaitos täyttää tiedon].</p>
<p>Tämän palvelun saavutettavuus on arvioitu itsearviointina. Arvioinnin ovat suorittaneet kehitystiimin käyttökokemussuunnittelijat.</p>

<h2>Digipalvelun saavutettavuuden tila</h2>
<p>Palvelu täyttää WCAG 2.1 saavutettavuusvaatimusten tasojen A ja AA kriteerit osittain.</p>

<h2>Sisällöt tai toiminnot, joissa voi olla saavutettavuuspuutteita</h2>

<h3>Tekstin responsiivisuus kapealla näytöllä</h3>
<p>Esitietolomakkeen ulkomailla suoritettua opintoa tarkentavan tekstikentän nimilappu katkeaa: &ldquo;Oppilaitos, opinnon nimi ja opinnon suorit...&rdquo; sen sijaan, että esimerkiksi rivittyisi kahdelle riville.</p>
<ul>
  <li><strong>Kriteeri:</strong> 1.4.10 Responsiivisuus (AA)</li>
  <li><strong>Vaikutus:</strong> Kohtalainen &ndash; sisältö on osittain saavuttamattomissa kapealla näkymällä.</li>
</ul>

<h3>Dialogi-ikkunat</h3>
<p>Android-laitteilla TalkBack-ruudunlukijaa käytettäessä sovelluksen dialogi-ikkunoiden toiminnallisuudet (mm. tallennusdialogi ja keskeytyksen vahvistusdialogi) eivät ole käytettävissä. Kohdistusta ei voi siirtää dialogin painikkeisiin, mikä estää palvelun keskeisten toimintojen käytön. Väliaikainen kiertotie on poistaa TalkBack käytöstä dialogin avauduttua ja ottaa se käyttöön dialogin sulkeuduttua.</p>
<ul>
  <li><strong>Kriteeri:</strong> 1.3.1 Informaatio ja suhteet (A)</li>
  <li><strong>Vaikutus:</strong> Estävä</li>
</ul>

<h3>Ruudunlukijan kohdistuminen haastatteluosiossa</h3>
<p>Haastattelunäkymässä ruudunlukijan kohdistus ei ohjaudu OSTU-botin ensimmäiseen viestiin, vaan käyttäjän tulee itse navigoida viesteihin.</p>
<ul>
  <li><strong>Kriteeri:</strong> 2.4.3 Kohdistusjärjestys (A)</li>
  <li><strong>Vaikutus:</strong> Kohtalainen &ndash; Ruudunlukijan käyttäjä ei saa haastattelun alussa tietoa botin tervehdyksestä tai ohjeista, mikä vaikeuttaa haastattelutilanteen ymmärtämistä ja sujuvaa aloittamista. Sisältö on kuitenkin saavutettavissa navigoimalla manuaalisesti.</li>
</ul>

<h3>Tilasta kertovat viestit haastattelun aikana</h3>
<p>Ruudunlukija ei lue haastattelun aikana botin vastauksen latautumisesta kertovaa tilatietoa (&ldquo;OSTU-botti kirjoittaa&rdquo;).</p>
<ul>
  <li><strong>Kriteeri:</strong> 4.1.3 Tilasta kertovat viestit (AA)</li>
  <li><strong>Vaikutus:</strong> Vähäinen &ndash; Ruudunlukijan käyttäjä ei saa tietoa siitä, että botti käsittelee vastausta, mikä voi aiheuttaa epävarmuutta siitä, onko viesti lähetetty onnistuneesti ja onko vastausta tulossa. Botin vastaus kuitenkin luetaan automaattisesti sen saavuttua.</li>
</ul>

<h3>PDF-muotoinen raportti</h3>
<p>OSTU-palvelun käytön lopputuloksena muodostuva raportti käyttäjän mahdollisesti tutkintoon soveltuvasta aikaisemmasta osaamisesta tarjotaan käyttäjälle kahdessa muodossa: Raportin sisältö on luettavissa heti haastatteluvaiheen jälkeen käyttäjälle avautuvalta html-sivulta. Lisäksi saman sisältöinen raportti on ladattavissa esimerkiksi opettajalle toimittamista varten raporttinäkymän sivulta pdf-muotoisena dokumenttina. Tämä pdf-muotoinen raportti ei täytä kaikkia saavutettavuusvaatimuksia.</p>

<h2>Huomasitko saavutettavuuspuutteen digipalvelussamme?</h2>
<p>Kerro se meille ja teemme parhaamme puutteen korjaamiseksi.</p>
<p>Otamme mielellämme vastaan palautetta tämän sivuston saavutettavuudesta. Voit pyytää tietoja tai palvelun saavutettavassa muodossa niiltä osin kuin saavutettavuuden vaatimukset jäävät täyttymättä pyytämällä näitä tämän palauteprosessin kautta.</p>
<p>Voit ottaa yhteyttä seuraavilla tavoilla:</p>
<ul>
  <li>Puhelin: [oppilaitos täyttää tiedon]</li>
  <li>Sähköposti: [oppilaitos täyttää tiedon]</li>
</ul>
<p>Pyrimme vastaamaan palautteisiin viivytyksettä, viimeistään kahden viikon kuluessa yhteydenotosta.</p>

<h2>Valvontaviranomainen</h2>
<p>Jos huomaat sivustolla saavutettavuusongelmia, anna ensin palautetta meille eli sivuston ylläpitäjälle. Saat vastauksen 14 päivän kuluessa. Jos et ole tyytyväinen saamaasi vastaukseen tai et saa vastausta lainkaan kahden viikon aikana, voit tehdä ilmoituksen valvontaviranomaiselle.</p>
<p><strong>Valvontaviranomaisen yhteystiedot</strong></p>
<p>Liikenne- ja viestintävirasto Traficom, saavutettavuusvalvonta</p>
<ul>
  <li>Sähköposti: <a href="mailto:saavutettavuus@traficom.fi">saavutettavuus@traficom.fi</a></li>
  <li>Puhelin: 029 534 5000 (vaihde)</li>
  <li>Verkko: <a href="https://www.saavutettavuusvaatimukset.fi" target="_blank" rel="noopener noreferrer">www.saavutettavuusvaatimukset.fi</a></li>
</ul>`,
  sv: `<h1>Tillgänglighetsutlåtande för OSTU-tjänsten</h1>
<p>Utlåtandet har upprättats 5.3.2026.</p>
<p>Utlåtandet har uppdaterats [läroanstalten fyller i uppgiften].</p>
<p>Tillgängligheten för denna tjänst har bedömts genom självutvärdering. Bedömningen har utförts av utvecklingsteamets UX-designers.</p>

<h2>Digitaltjänstens tillgänglighetsstatus</h2>
<p>Tjänsten uppfyller delvis kriterierna för WCAG 2.1 tillgänglighetskraven på nivåerna A och AA.</p>

<h2>Innehåll eller funktioner som kan ha tillgänglighetsbrister</h2>

<h3>Textens responsivitet på smal skärm</h3>
<p>Etiketten för textfältet som specificerar utlandsstudier i förhandsinformationsblanketten bryts av: &ldquo;Läroanstalt, studiens namn och studiens genom...&rdquo; i stället för att radbrytas på två rader.</p>
<ul>
  <li><strong>Kriterium:</strong> 1.4.10 Responsivitet (AA)</li>
  <li><strong>Inverkan:</strong> Måttlig &ndash; innehållet är delvis otillgängligt i smal vy.</li>
</ul>

<h3>Dialogrutor</h3>
<p>På Android-enheter med TalkBack-skärmläsaren fungerar inte programmets dialogrutor (bl.a. spara-dialogen och bekräftelsedialogen för avbrytning). Fokus kan inte flyttas till dialogens knappar, vilket hindrar användningen av tjänstens centrala funktioner. En tillfällig lösning är att stänga av TalkBack när dialogen öppnats och slå på den igen efter att dialogen stängts.</p>
<ul>
  <li><strong>Kriterium:</strong> 1.3.1 Information och relationer (A)</li>
  <li><strong>Inverkan:</strong> Blockerande</li>
</ul>

<h3>Skärmläsarens fokusering i intervjusektionen</h3>
<p>I intervjuvyn styrs inte skärmläsarens fokus till OSTU-botens första meddelande utan användaren måste själv navigera till meddelandena.</p>
<ul>
  <li><strong>Kriterium:</strong> 2.4.3 Fokusordning (A)</li>
  <li><strong>Inverkan:</strong> Måttlig &ndash; Skärmläsaranvändaren får inte information om botens hälsning eller instruktioner i början av intervjun, vilket försvårar förståelsen av intervjusituationen och en smidig start. Innehållet är dock tillgängligt genom manuell navigering.</li>
</ul>

<h3>Statusmeddelanden under intervjun</h3>
<p>Skärmläsaren läser inte upp statusinformation om att botens svar laddas (&ldquo;OSTU-boten skriver&rdquo;) under intervjun.</p>
<ul>
  <li><strong>Kriterium:</strong> 4.1.3 Statusmeddelanden (AA)</li>
  <li><strong>Inverkan:</strong> Liten &ndash; Skärmläsaranvändaren får inte information om att boten bearbetar svaret, vilket kan orsaka osäkerhet om huruvida meddelandet skickades korrekt och om ett svar är på väg. Botens svar läses dock upp automatiskt när det anländer.</li>
</ul>

<h3>Rapport i PDF-format</h3>
<p>Rapporten som genereras som slutresultat av OSTU-tjänsten om användarens eventuella tidigare kompetens som kan vara tillämplig för examen erbjuds användaren i två format: Rapportens innehåll kan läsas direkt efter intervjufasen på den html-sida som öppnas för användaren. Dessutom kan en rapport med samma innehåll laddas ner i pdf-format från rapportvyn, till exempel för att skicka till läraren. Denna rapport i pdf-format uppfyller inte alla tillgänglighetskrav.</p>

<h2>Har du upptäckt en tillgänglighetsbrist i vår digitala tjänst?</h2>
<p>Berätta det för oss så gör vi vårt bästa för att åtgärda bristen.</p>
<p>Vi tar gärna emot feedback om denna webbplats tillgänglighet. Du kan begära information eller tjänsten i tillgängligt format i de delar där tillgänglighetskraven inte uppfylls genom att begära detta via denna feedbackprocess.</p>
<p>Du kan kontakta oss på följande sätt:</p>
<ul>
  <li>Telefon: [läroanstalten fyller i uppgiften]</li>
  <li>E-post: [läroanstalten fyller i uppgiften]</li>
</ul>
<p>Vi strävar efter att svara på feedback utan dröjsmål, senast inom två veckor efter kontakten.</p>

<h2>Tillsynsmyndighet</h2>
<p>Om du upptäcker tillgänglighetsproblem på webbplatsen, ge först feedback till oss, det vill säga webbplatsens administratör. Du får svar inom 14 dagar. Om du inte är nöjd med svaret du fått eller inte får något svar alls inom två veckor kan du göra en anmälan till tillsynsmyndigheten.</p>
<p><strong>Tillsynsmyndighetens kontaktuppgifter</strong></p>
<p>Transport- och kommunikationsverket Traficom, tillgänglighetstillsyn</p>
<ul>
  <li>E-post: <a href="mailto:tillganglighet@traficom.fi">tillganglighet@traficom.fi</a></li>
  <li>Telefon: 029 534 5000 (växel)</li>
  <li>Webb: <a href="https://www.tillganglighetskrav.fi" target="_blank" rel="noopener noreferrer">www.tillganglighetskrav.fi</a></li>
</ul>`,
  en: `<h1>Accessibility statement for the OSTU service</h1>
<p>This statement was drawn up on 5 March 2026.</p>
<p>This statement was last updated on [the institution fills in this information].</p>
<p>The accessibility of this service has been assessed through self-evaluation. The assessment was carried out by the development team's UX designers.</p>

<h2>Accessibility status of the digital service</h2>
<p>The service partially meets the WCAG 2.1 accessibility requirements at levels A and AA.</p>

<h2>Content or features that may have accessibility shortcomings</h2>

<h3>Text responsiveness on a narrow screen</h3>
<p>The label of the text field specifying studies completed abroad in the pre-information form is truncated: &ldquo;Institution, name of the study and study compl...&rdquo; instead of, for example, wrapping onto two lines.</p>
<ul>
  <li><strong>Criterion:</strong> 1.4.10 Reflow (AA)</li>
  <li><strong>Impact:</strong> Moderate &ndash; content is partly inaccessible in a narrow viewport.</li>
</ul>

<h3>Dialog windows</h3>
<p>On Android devices using the TalkBack screen reader, the application's dialog window functions (including the save dialog and the interruption confirmation dialog) are not usable. Focus cannot be moved to the dialog buttons, which prevents the use of the service's essential functions. A temporary workaround is to disable TalkBack when the dialog opens and re-enable it after the dialog closes.</p>
<ul>
  <li><strong>Criterion:</strong> 1.3.1 Info and Relationships (A)</li>
  <li><strong>Impact:</strong> Blocking</li>
</ul>

<h3>Screen reader focus in the interview section</h3>
<p>In the interview view, the screen reader focus is not directed to the OSTU-bot's first message; the user must navigate to the messages manually.</p>
<ul>
  <li><strong>Criterion:</strong> 2.4.3 Focus Order (A)</li>
  <li><strong>Impact:</strong> Moderate &ndash; The screen reader user does not receive information about the bot's greeting or instructions at the start of the interview, making it harder to understand the interview situation and start smoothly. However, the content is accessible through manual navigation.</li>
</ul>

<h3>Status messages during the interview</h3>
<p>The screen reader does not read the status information about the bot's response loading (&ldquo;OSTU-bot is typing&rdquo;) during the interview.</p>
<ul>
  <li><strong>Criterion:</strong> 4.1.3 Status Messages (AA)</li>
  <li><strong>Impact:</strong> Minor &ndash; The screen reader user is not informed that the bot is processing a response, which may cause uncertainty about whether the message was sent successfully and whether a response is coming. However, the bot's response is read automatically when it arrives.</li>
</ul>

<h3>PDF report</h3>
<p>The report generated as the end result of the OSTU service, describing the user's potentially applicable prior competence for the qualification, is offered to the user in two formats: The report content can be read immediately after the interview phase on the HTML page that opens for the user. Additionally, a report with the same content can be downloaded in PDF format from the report view, for example to deliver to a teacher. This PDF report does not meet all accessibility requirements.</p>

<h2>Have you noticed an accessibility shortcoming in our digital service?</h2>
<p>Let us know and we will do our best to fix it.</p>
<p>We welcome feedback on the accessibility of this website. You can request information or the service in an accessible format where the accessibility requirements are not met by requesting this through this feedback process.</p>
<p>You can contact us in the following ways:</p>
<ul>
  <li>Phone: [the institution fills in this information]</li>
  <li>Email: [the institution fills in this information]</li>
</ul>
<p>We aim to respond to feedback without delay, within two weeks of contact at the latest.</p>

<h2>Supervisory authority</h2>
<p>If you notice accessibility problems on the site, first give feedback to us, the site administrator. You will receive a response within 14 days. If you are not satisfied with the response you received, or if you do not receive a response at all within two weeks, you can file a report with the supervisory authority.</p>
<p><strong>Contact details of the supervisory authority</strong></p>
<p>Finnish Transport and Communications Agency Traficom, Digital Accessibility Supervision</p>
<ul>
  <li>Email: <a href="mailto:saavutettavuus@traficom.fi">saavutettavuus@traficom.fi</a></li>
  <li>Telephone: 029 534 5000 (switchboard)</li>
  <li>Web: <a href="https://www.webaccessibility.fi" target="_blank" rel="noopener noreferrer">www.webaccessibility.fi</a></li>
</ul>`,
};
