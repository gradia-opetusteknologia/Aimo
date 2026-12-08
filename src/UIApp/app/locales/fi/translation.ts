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

export default {
  errors: {
    forbidden: {
      title: "Ei käyttöoikeutta",
      body: "Tunnuksellasi ei ole oikeutta käyttää Aimoa. Jos uskot, että tämän pitäisi onnistua, ole yhteydessä ylläpitoon. Voit myös kirjautua ulos ja yrittää toisella tunnuksella.",
    },
    notFound: {
      title: "404",
      body: "Pyydettyä sivua ei löytynyt.",
    },
    generic: {
      title: "Jokin meni vikaan",
      body: "Tapahtui odottamaton virhe. Yritä uudelleen.",
    },
    backToHome: "Palaa etusivulle",
  },
  preInformation: {
    basicInfoTitle: "Suoritettava tutkinto",
  },
  dialogs: {
    common: {
      cancel: "Peruuta",
    },
    exitSurvey: {
      title: "Haluatko varmasti keskeyttää kyselyn?",
      text: "Jos keskeytät kyselyn tai poistut sivulta, vastauksiasi ei tallenneta. Sinun täytyy aloittaa koko kysely alusta.",
      confirm: "Keskeytä ja poistu",
    },
    backToPreInfo: {
      title: "Haluatko varmasti palata esitietoihin?",
      text1:
        "Jos palaat esitietoihin, nykyinen haastattelu poistetaan pysyvästi. Sinun täytyy aloittaa haastattelu alusta.",
      cancel: "Jatka haastattelua",
      confirm: "Palaa ja poista haastattelu",
      navButton: "Palaa esitietoihin",
    },
    createReport: {
      title: "Haluatko tallentaa vastaukset ja luoda raportin?",
      text: "Et voi palata haastatteluun sen jälkeen, kun raportti on luotu. Jos haluat muokata tietoja, sinun täytyy aloittaa haastattelu alusta.",
      confirm: "Lopeta ja luo raportti",
    },
    tallennaKysely: {
      title: "Haluatko poistua kyselystä?",
      text: "Vastauksesi tallentuvat automaattisesti, joten voit jatkaa keskeneräistä kyselyä myöhemmin Omat tiedot -näkymästä.",
      exit: "Poistu",
    },
    tallennusEpaonnistui: {
      title: "Tallennus epäonnistui",
      text: "Viimeisimpiä muutoksiasi ei voitu tallentaa. Voit yrittää uudelleen tai poistua, jolloin viimeisimmät muutokset menetetään. Aiemmin tallentuneet vastaukset säilyvät.",
      exitWithoutSave: "Poistu tallentamatta",
      retry: "Yritä uudelleen",
    },
    korvaaLuonnos: {
      title: "Korvataanko aiempi luonnos?",
      text: "Sinulla on jo tallennettu keskeneräinen kysely. Uuden kyselyn aloittaminen poistaa aiemman luonnoksen pysyvästi.",
      confirm: "Aloita uusi ja korvaa",
    },
    korvaaRaportti: {
      title: "Korvataanko aiempi raportti?",
      text: "Sinulla on jo aiemmin luotu raportti. Uuden kyselyn aloittaminen ja sen valmistuminen korvaa aiemman raportin pysyvästi.",
      confirm: "Aloita uusi kysely",
    },
  },
  button: {
    startInterview: "Aloita haastattelu",
    startSurvey: "Aloita kysely",
  },
  nav: {
    previous: "Edellinen",
    next: "Seuraava",
    back: "Takaisin",
    report: "Luo raportti",
    exit: "Poistu",
    progress_indicator: "Edistymismittari",
    step_navigation: "Sivunavigointi",
    banner: "Ylätunniste",
    main_content: "Pääsisältö",
    adminLink: "Avaa hallintakäyttöliittymä uudessa välilehdessä",
  },
  status: {
    in_progress: "kesken",
    completed: "valmis",
    not_started: "ei aloitettu",
  },
  tutkinto: {
    heading: "Tutkinnon valinta",
    select: "Valitse tutkinto, jota olet suorittamassa",
    search: "Hae tutkintoa",
    searchPlaceholder: "Kirjoita tutkinnon tai tutkintonimikkeen nimi",
    noMatches: "Hakua vastaavia tutkintoja ei löytynyt.",
    noneConfigured: "Tutkintoja ei määritelty, ole yhteydessä järjestelmän ylläpitäjään",
    voimaantulo: "Voimaantulo: {{date}}",
    avaaEperusteet: "Avaa ePerusteissa",
    avaaTotsu: "Avaa toteuttamissuunnitelma",
    reload: "Lataa tutkinnot uudelleen",
    profiiliHeading: "Profiili *",
    profiiliPlaceholder: "Valitse profiili",
    osaamisalaHeading: "Osaamisala *",
    osaamisalaPlaceholder: "Valitse osaamisala",
    osaamisalaNotYet: "Ei vielä valittu",
    tutkintonimikeHeading: "Tutkintonimike *",
    tutkintonimikePlaceholder: "Valitse tutkintonimike",
    tutkintonimikeNotYet: "Ei vielä valittu",
    loading: "Ladataan tutkintotietoja",
    loadError:
      "Tutkintojen lataus epäonnistui. Yritä uudelleen ja jos vika ei korjaannu, ole yhteydessä ylläpitoon.",
    errors: {
      required: "Valitse tutkinto",
      profiiliRequired: "Valitse profiili",
      osaamisalaRequired:
        "Valitse osaamisala (myös \u201cEi vielä valittu\u201d on kelvollinen valinta)",
      tutkintonimikeRequired: "Valitse tutkintonimike",
    },
  },
  aloitus: {
    title: "Aimo - AI M\u00e4 osaan!",
    welcome:
      "Tervetuloa k\u00e4ytt\u00e4m\u00e4\u00e4n Aimo-sovellusta! Aimon avulla voit selvitt\u00e4\u00e4, mit\u00e4 aiempaa osaamista sinulla on ja miten osaaminen liittyy nyt aloittamaasi tutkintoon.",
    upnIntro: "Olet kirjautunut sis\u00e4\u00e4n tunnuksella:",
    continue: "Jatka",
    languageGroupLabel: "Kielen valinta",
  },
  omatTiedot: {
    title: "Omat tiedot",
    startNew: "Aloita uusi kysely",
    loadError:
      "Omien tietojesi lataaminen epäonnistui. Palvelu voi olla hetkellisesti poissa käytöstä. Yritä uudelleen hetken kuluttua.",
    cards: {
      osaamisala: "Osaamisala: {{name}}",
      luonnos: {
        heading: "Keskeneräinen kysely",
        updatedAt: "Päivitetty {{date}}",
        expiresAt: "Poistuu {{date}}",
        continue: "Jatka kyselyä",
      },
      raportti: {
        heading: "Aiempi raportti",
        createdAt: "Luotu {{date}}",
        expiresAt: "Poistuu {{date}}",
        open: "Avaa raportti",
      },
    },
  },
  aloitaKysely: {
    title: "Aloita kysely",
    languageHeading: "Valitse kyselyn kieli",
    lockWarning:
      "Huom. Kun aloitat kyselyn, kieli lukitaan koko kyselyn osalta. Raportti on lopulta saatavilla kaikilla kielillä automaattikäännösten avulla.",
    start: "Aloita",
  },
  esitaytto: {
    ilmoitus:
      "Esitiedot on esitäytetty aiemmasta kyselystäsi. Tarkista tiedot ja muokkaa niitä tarvittaessa.",
    ilmoitusPaivalla:
      "Esitiedot on esitäytetty aiemmasta kyselystäsi {{paiva}}. Tarkista tiedot ja muokkaa niitä tarvittaessa.",
    sulje: "Sulje ilmoitus",
  },
  opintopolku: {
    heading: "Hae tiedot Oma Opintopolku -palvelusta",
    intro:
      'Voit hakea opintotiedot suoraan <palvelu>Oma Opintopolku</palvelu> -palvelusta. Kirjaudu palveluun ja luo linkki omiin tietoihisi. Kopioi linkki alla olevaan kenttään ja valitse "Hae tiedot". Sovellus täyttää automaattisesti linkin kautta saatavilla olevat opintotiedot. Tarkista tiedot ja täydennä tarvittaessa puuttuvat kohdat.',
    aiemminHaettu:
      "Opintotietosi on haettu Oma Opintopolku -palvelusta {{paiva}}. Jos tietoihin on tullut muutoksia sen jälkeen, hae ne uudelleen.",
    helpLink: "Ohje jakolinkin luomiseen",
    helpLinkUrl: "https://opintopolku.fi/oma-opintopolku/",
    linkLabel: "Oma Opintopolku -linkki",
    linkPlaceholder: "https://opintopolku.fi/koski/opinnot/...",
    linkValidationError:
      "Tarkista linkki. Sen tulee alkaa https://opintopolku.fi/koski/opinnot/ ja sisältää kelvollinen tunniste.",
    fetch: "Hae tiedot",
    clear: "Tyhjennä lomake",
    cancel: "Peruuta",
    reportSource: "Lähde: Oma Opintopolku",
    koulutustyyppi: {
      peruskoulu: "Peruskoulu",
      ammatillinenKoulutus: "Ammatillinen koulutus",
      lukio: "Lukio",
      ammattikorkeakoulu: "Ammattikorkeakoulu",
      yliopisto: "Yliopisto",
    },
    riviTila: {
      valmistunut: "Valmistunut",
      kesken: "Kesken",
      keskeytynyt: "Keskeytynyt",
      osittain: "Suoritettu osittain",
    },
    suorituksenOsuus: {
      alle_puolet: "Suoritettu alle puolet",
      noin_puolet: "Suoritettu noin puolet",
      yli_puolet: "Suoritettu yli puolet",
    },
    status: {
      loading: "Haetaan tietoja Oma Opintopolku -palvelusta…",
      success: {
        title: "Tiedot haettu onnistuneesti",
        subTitle: "Haetut opintosuoritukset:",
        skipped: "Ohitetut suoritukset: {{lista}}",
      },
      error: {
        title: "Tietojen hakeminen ei onnistunut",
        vanhentunut:
          "Linkki on vanhentunut tai virheellinen. Luo uusi jakolinkki Oma Opintopolku -palvelussa ja yritä uudelleen.",
        validointi: "Linkki ei kelpaa. Tarkista, että liitit oikean Oma Opintopolku -jakolinkin.",
        verkko:
          "Tietojen hakeminen ei onnistunut yhteysongelman vuoksi. Yritä hetken kuluttua uudelleen.",
        skeema: "Palvelusta saatua tietoa ei voitu lukea. Yritä uudelleen tai täytä tiedot käsin.",
        tuntematon: "Tietojen hakeminen ei onnistunut. Yritä uudelleen tai täytä tiedot käsin.",
      },
    },
    clearConfirm: {
      title: "Tyhjennetäänkö lomake?",
      text: "Tällöin haetut opintotiedot poistuvat ja sinun täytyy hakea ne uudelleen tarvittaessa.",
      confirm: "Tyhjennä",
    },
  },
  userMenu: {
    openMenu: "Avaa käyttäjävalikko",
    languageHeading: "Kieli",
    logout: "Kirjaudu ulos",
  },
  autosave: {
    saved: "Tallennettu",
    failed: "Tallennus epäonnistui",
  },
  snackbar: {
    logoutComingSoon: "Kirjautuminen on simuloitu — toiminto ei ole vielä käytössä.",
  },
  tietoja: {
    title: "Aimo - Osaamisen tunnistaminen",
    p1: "Aimon käyttö alkaa esitietolomakkeen täyttämisellä. Täytä lomakkeelle huolellisesti kaikki tiedot aiemmasta koulutuksesta ja työkokemuksesta.",
    p2: "Seuraavassa vaiheessa Aimo haastattelee sinua ja tarkentaa tietoja, joita olet antanut esitietolomakkeella. Et voi täydentää esitietolomaketta aloitettuasi haastattelun, mutta antamasi esitiedot tallentuvat Aimo-sovellukseen.",
    p3: "Kun haastattelu päättyy, Aimo luo sinulle osaamisraportin. Voit käyttää osaamisraporttia oman opintopolkusi suunnittelussa yhdessä opettajan kanssa. Osaamisraportti auttaa sinua myös ymmärtämään tutkinnon rakennetta ja tunnistamaan omia vahvuuksia.",
    p4: "Kun olet valmis, muista tallentaa raportti omiin tiedostoihin ja jaa se opettajalle saamiesi ohjeiden mukaan. Viimeisin raporttisi tallentuu Aimo-sovellukseen.",
    start: "Aloita",
  },
  stage: {
    Aloitus: "Aloitus",
    Esitiedot: "Esitiedot",
    Haastattelu: "Haastattelu",
  },
  stageStep: {
    Aloitus: "Aloitus",
    SuoritettavaTutkinto: "Suoritettava tutkinto",
    Opinnot: "Opinnot",
    LuvatKortit: "Luvat ja kortit",
    Työkokemus: "Työkokemus",
  },
  haastattelu: {
    botName: "Aimo",
    typing: "Aimo kirjoittaa",
    topicError: "Haastattelun aiheita ei voitu ladata.",
    suggestionError: "Ehdotuksen haku epäonnistui",
    loadError:
      "Haastattelun aloittaminen epäonnistui. Yritä uudelleen ja jos vika ei korjaannu, ole yhteydessä ylläpitoon.",
    send: "Lähetä",
    inputPlaceholder: "Kirjoita viesti...",
    inputHelp: "Enter lähettää viestin. Shift+Enter lisää rivinvaihdon.",
    you: "Sinä",
    ended:
      'Kiitos vastauksistasi! Olen nyt saanut tarvittavat tiedot osaamisestasi. Muista painaa lopuksi "Luo raportti"!',
    intro: {
      bubble1: "Hei! Olen Aimo, tekoälyavustaja. Kysyn tarkentavia kysymyksiä osaamisestasi.",
      bubble2:
        'Jos et ymmärrä kysymystä tai aihe tuntuu epäolennaiselta, voit kertoa siitä minulle. Kerro omin sanoin tai kirjoita esimerkiksi:<ul><li>"Kysymys on vaikea. Voitko muotoilla sen yksinkertaisemmin?"</li><li>"Olen mielestäni jo vastannut tähän. Voidaanko siirtyä eteenpäin?"</li></ul>Vastauksiasi käsitellään luottamuksellisesti. Ethän kuitenkaan jaa yksityisiä tietoja, jotka eivät liity kysymyksiin.',
    },
    messagesRegion: "Viestit",
    composerRegion: "Kirjoita viesti",
    loading: {
      title: "Haastattelua valmistellaan...",
      note: "Tässä voi kestää noin 30 sekuntia. Odota rauhassa, älä sulje tai lataa sivua uudelleen!",
    },
  },
  raportti: {
    loading: {
      title: "Odota, raporttia luodaan...",
      titleStored: "Avataan raporttia...",
      note: "Tässä voi kestää noin 90 sekuntia. Odota rauhassa, älä sulje tai lataa sivua uudelleen!",
    },
    errorTitle: "Jokin meni vikaan",
    error: "Raportin hakeminen epäonnistui",
    retry: "Yritä uudelleen",
    loadError:
      "Raportin lataaminen epäonnistui. Yritä uudelleen ja jos vika ei korjaannu, ole yhteydessä ylläpitoon.",
    regenerate: "Luo raportti uudestaan",
    done: {
      title: "Valmis!",
      opened: "Raportti on avattu uudelle välilehdelle.",
      reminder:
        "Tällä sivulla voit tutkia Aimo-raporttiasi. Voit avata raportin PDF-muodossa ja tallentaa sen omiin tiedostoihisi. Viimeisin raporttisi tallentuu Aimo-sovellukseen.",
      newReport:
        "Puuttuuko raportista tietoja? Voit luoda uuden raportin palaamalla esitietolomakkeelle. Silloin sinun täytyy aloittaa Aimon haastattelu alusta.",
      openReport: "Avaa PDF",
    },
    preview: "Esikatselu (JSON)",
    back: "Palaa ja luo uusi raportti",
    pdf: {
      avaaTiedostonaTitle: "Avaa tiedostona",
      kieliLabel: "Kieli",
      kieliOptions: {
        fi: "suomi",
        sv: "ruotsi",
        en: "englanti",
      },
      alkuperaisenKielenHuomautus:
        "Tekoälyn muodostamat analyysit on käännetty valitulle kielelle automaattisesti alkuperäisestä haastattelukielestä ({{alkuperainenKieli}}), joten yksittäisissä ilmaisuissa voi olla pieniä eroja.",
    },
  },
  raporttiPdf: {
    header: {
      subtitle:
        "Opiskelijan osaaminen suhteessa tutkinnon osien ammattitaitovaatimuksiin ja osaamistavoitteisiin",
      degree: "Tutkinto",
      osaamisala: "Osaamisala",
      osaamisalaEiValittu: "Ei vielä valittu",
      tutkintonimike: "Tutkintonimike",
    },
    title: "Raportti",
    ostuRaporttiTitle: "Aimo-raportti",
    sections: {
      summary: "Yhteenveto",
      aiempi: "Aiempi osaaminen",
      compared: "Osaaminen suhteessa tutkintoon",
    },
    osaamisalaEiValittuHuomautus:
      "Osaamisalaa ei ole vielä valittu, joten raportilla näkyvät kaikkien osaamisalojen pakolliset tutkinnon osat. Opiskelija suorittaa lopulta yhden osaamisalan osat, joten osaamispisteiden yhteismäärä on tutkinnon laajuutta suurempi.",
    legend: {
      osaamista: "osaamista",
      jonkinVerran: "jonkin verran osaamista",
      eiTunnistettu: "osaamista ei tunnistettu",
      unit: "tutkinnon osaa",
    },
    legend_full: {
      osaamista: "Tutkinnon osat, joissa osaamista:",
      jonkinVerran: "Tutkinnon osat, joissa jonkin verran osaamista:",
      eiTunnistettu: "Tutkinnon osat, joissa ei tunnistettu osaamista:",
    },
    analyysiKategoriat: {
      tyokokemus: "Työkokemus",
      opinnot: "Opinnot",
      harrastukset: "Harrastukset",
    },
    yto: {
      lahteet: "Yhteisten tutkinnon osien tunnistus perustuu opintoihin: {{lahteet}}.",
      lahdeTyyppi: {
        lukio: "Lukio-opinnot",
        ammatillinen_pt: "Ammatillinen perustutkinto",
      },
      valmistui: "valmistunut {{vuosi}}",
      aloitettu: "aloitettu {{vuosi}}",
      taydennysSelite:
        "osaaminen vastaa osa-aluetta, mutta osa osaamistavoitteista jää täydennettäväksi",
      tunnistamattaHuomautus:
        "Aimo-sovellus tunnistaa yhteisiin tutkinnon osiin liittyvää osaamista vain lukio-opinnoista tai aiemmista ammatillisen perustutkinnon opinnoista, jos tiedot on tuotu Oma Opintopolku -palvelun kautta.",
    },
    priorStudies: {
      title: "Opinnot",
      graduated: "Valmistunut",
      progress: "Suoritettu",
    },
    suoritus: {
      osuus: {
        alle_puolet: "alle puolet",
        noin_puolet: "noin puolet",
        yli_puolet: "yli puolet",
      },
    },
    work: {
      title: "Työkokemus",
    },
    hobbies: {
      title: "Vapaa-ajalla kertynyt osaaminen ja harrastukset",
      empty: "Ei tunnistettu",
    },
    common: {
      years: "vuotta",
    },
    disclaimer:
      "Tämä raportti sisältää arvion opiskelijan aiemmasta osaamisesta suhteessa tutkinnon osiin. Raportti ei ota kantaa siihen, onko aiempi osaaminen mahdollista tunnustaa osaksi tutkintoa. Osaamisen mahdollinen tunnustaminen suoritetaan erikseen.",
    aiNote:
      "Raportin ja yhteenvetojen muodostamiseen on käytetty tekoälyä. Tekoälyn muodostamissa päätelmissä tai kuvauksissa saattaa olla virheitä.",
    structureMissing: "Rakenne puuttuu.",
    first: {
      org: "Oppilaitos",
      degree: "Suoritettava tutkinto: [tutkinnon nimi]",
      student: "[Opiskelijan tunniste]",
      completion:
        "Haastattelu suoritettiin kokonaan / Haastattelu suoritettu osittain (X vastausta puuttuu)",
    },
  },
  common: {
    yes: "Kyllä",
    no: "Ei",
    retry: "Yritä uudelleen",
    required: "pakollinen",
    opensInNewTab: "avautuu uuteen välilehteen",
    eiArkaluonteisiaTietoja: "Älä kirjoita terveystietoja tai muita arkaluonteisia tietoja.",
    error: {
      generic: "Jokin meni vikaan. Yritä uudelleen.",
    },
  },
  opinnot: {
    heading: "Opinnot",
    perusKoulu: {
      sectionTitle: "Perusopetus tai vastaavat opinnot",
      statusQuestion: "Oletko suorittanut perusopetuksen oppimäärän tai vastaavat opinnot?",
      opt_graduated: "Olen suorittanut perusopetuksen ja minulla on päättötodistus",
      opt_partial: "Olen suorittanut perusopetuksen osittain",
      opt_none: "En ole suorittanut ollenkaan perusopetusta",
      gradYear: "Päättymisvuosi",
      locationQuestion: "Missä suoritit perusopetuksen tai vastaavat opinnot?",
      locationFinland: "Suomessa",
      locationAbroad: "Muualla kuin Suomessa",
    },
    afterBasic: {
      heading: "Opinnot peruskoulun jälkeen",
    },
    jatkoOpinnot: {
      title: "Oletko suorittanut näitä opintoja Suomessa?",
      description: "Valitse kaikki, joita olet opiskellut edes jonkin verran.",
      options: {
        lukio: "Lukio",
        ammatillinenKoulutus: "Ammatillinen koulutus",
        ammattikorkeakoulu: "Ammattikorkeakoulu",
        yliopisto: "Yliopisto",
        muu: "Jokin muu, esim. valmentava koulutus",
      },
      otherLabel: 'Jos vastasit "Jokin muu", kerro oppilaitos, opinnon nimi ja suoritusajankohta',
    },
    ulkomailla: {
      sectionTitle: "Opinnot ulkomaisessa oppilaitoksessa",
      title: "Oletko suorittanut opintoja ulkomaisessa oppilaitoksessa?",
      description:
        'Tässä tarkoitetaan opintoja, jotka on suoritettu pääosin ulkomailla. Jos olet opiskellut pääosin Suomessa ja suorittanut vaihto-opintoja ulkomailta, valitse "Ei".',
      typesQuestion: "Oletko suorittanut näitä opintoja toisessa maassa?",
      typesDescription: "Valitse kaikki opinnot, joita olet opiskellut edes jonkin verran.",
      types: {
        lukio: "Lukiota vastaavat opinnot",
        ammatillinen: "Ammatillista koulutusta vastaavat opinnot",
        ammattikorkea: "Ammattikorkeakoulua vastaavat opinnot",
        yliopisto: "Yliopistoa vastaavat opinnot",
        muu: "Jokin muu",
      },
      ammatillinenDetailsLabel: "Oppilaitos, opinnon nimi ja opinnon suoritusajankohta",
      muuDetailsLabel: "Oppilaitos, opinnon nimi ja opinnon suoritusajankohta",
    },
    errors: {
      peruskouluStatus_required: "Valitse vaihtoehto",
      grad_year_required: "Päättymisvuosi puuttuu",
      grad_year_invalid: "Syötä kelvollinen vuosi",
      jalkiOpinnot_required: "Valitse vähintään yksi vaihtoehto",
      muu_required: "Kuvaus vaaditaan",
      ulkomailla_required: "Valitse kyllä tai ei",
      ulkomailla_kuvaus_required: "Kerro opinnoista",
      peruskoulu_maa_required: "Valitse missä suoritit peruskoulun tai vastaavat opinnot",
      ulkomaan_tyypit_required: "Valitse vähintään yksi opintotyyppi",
      ulkomaa_lukio_required: "Kerro lukio-opinnoista toisessa maassa",
      ulkomaa_ammatillinen_required: "Kerro ammatillisista opinnoista toisessa maassa",
      ulkomaa_ammattikorkea_required: "Kerro AMK-opinnoista toisessa maassa",
      ulkomaa_yliopisto_required: "Kerro yliopisto-opinnoista toisessa maassa",
      ulkomaa_muu_required: "Kerro muista opinnoista toisessa maassa",
    },
  },
  yliopisto: {
    heading: "Yliopisto-opinnot",
    intro1:
      "Täytä tiedot kaikista opinnoista, joita opiskelit Suomessa. Täytä tiedot myös niistä opinnoista, jotka jäivät kesken. Jos sinulla ei ole todistuksia käytettävissäsi, arvioi suoritusajankohta parhaasi mukaan.\n\nJos olet opiskellut useampaa opintoa yliopistossa, lisää opinto sivun alareunasta.",
    add: "Lisää yliopisto-opinto",
    item: {
      title: "Yliopisto",
      label_index: "Opinto {{index}}",
      remove: "Poista",
      field_name: "Tiedekunta ja pääaine",
      goalLabel: "Opintojen tavoite",
      goal_options: {
        tutkinto: "Tutkinto",
        kurssit: "Suoritin yksittäisiä kursseja",
      },
      degreeOrMajor: "Tiedekunta ja pääaine",
      graduatedQ: "Suorititko koko tutkinnon?",
      gradYear: "Valmistumisvuosi",
      progressQ: "Kuinka suuren osan tutkinnosta suoritit?",
      share: {
        alle_puolet: "Alle puolet",
        noin_puolet: "Noin puolet",
        yli_puolet: "Yli puolet",
      },
      startLabel: "Opintojen alku",
      endLabel: "Opintojen loppu",
      continues: "Opinto jatkuu edelleen",
      startYear: "Aloittamisvuosi",
      endYear: "Lopettamisvuosi",
      endYearOptional: "Lopettamisvuosi",
      errors: {
        required: "Tämä kenttä on pakollinen",
        goal_required: "Valitse opintojen tavoite",
        graduated_required: "Valitse kyllä tai ei",
        share_required: "Valitse vaihtoehto",
        year_required: "Syötä vuosi",
        year_invalid: "Anna nelinumeroinen vuosi",
        end_before_start: "Loppuvuosi ei voi olla ennen alkuvuotta",
      },
    },
  },
  lukio: {
    heading: "Lukio",
    graduatedQ: "Valmistuitko ylioppilaaksi?",
    gradYear: "Valmistumisvuosi",
    shareQ: "Kuinka suuren osan opinnoista suoritit?",
    share: {
      alle_puolet: "Alle puolet",
      noin_puolet: "Noin puolet",
      yli_puolet: "Yli puolet",
    },
    startYear: "Aloittamisvuosi",
    continues: "Opinto jatkuu edelleen",
    endYear: "Lopettamisvuosi",
    endYearOptional: "Lopettamisvuosi",
    errors: {
      required: "Valitse vaihtoehto",
      year_required: "Syötä vuosi",
      year_invalid: "Anna nelinumeroinen vuosi",
      end_before_start: "Loppuvuosi ei voi olla ennen alkuvuotta",
    },
  },
  ammatti: {
    heading: "Ammatilliset opinnot",
    intro1:
      "Täytä tiedot kaikista opinnoista, joita opiskelit Suomessa. Täytä tiedot myös niistä opinnoista, jotka jäivät kesken. Jos sinulla ei ole todistuksia käytettävissäsi, arvioi suoritusajankohta parhaasi mukaan.\n\nJos olet opiskellut useampaa ammatillista opintoa, lisää opinto sivun alareunasta.",
    add: "Lisää ammatillinen opinto",
    item: {
      title: "Ammatillinen koulutus",
      label_index: "Opinto {{index}}",
      remove: "Poista",
      aste: "Valitse aloittamasi opinto",
      aste_options: {
        perustutkinto: "Perustutkinto",
        ammattitutkinto: "Ammattitutkinto",
        erikoisammattitutkinto: "Erikoisammattitutkinto",
        tutkinnon_osa: "Tutkinnon osa tai osia",
      },
      field_name: "Koulutusala",
      graduatedQ: "Suorititko tavoitteen mukaiset opinnot?",
      progressQ: "Kuinka suuren osan tutkinnosta tai opinnoista suoritit?",
      startLabel: "Opintojen alku",
      endLabel: "Opintojen loppu",
      continues: "Opinto jatkuu edelleen",
      errors: {
        aste_required: "Valitse tutkinnon aste",
      },
    },
  },
  ammattikorkea: {
    heading: "Ammattikorkeakouluopinnot",
    intro1:
      "Täytä tiedot kaikista opinnoista, joita opiskelit Suomessa. Täytä tiedot myös niistä opinnoista, jotka jäivät kesken. Jos sinulla ei ole todistuksia käytettävissäsi, arvioi suoritusajankohta parhaasi mukaan.\n\nJos olet opiskellut useampaa opintoa ammattikorkeakoulussa, lisää opinto sivun alareunasta.",
    add: "Lisää ammattikorkeakouluopinto",
    item: {
      title: "Ammattikorkeakoulu",
      label_index: "Opinto {{index}}",
      remove: "Poista",
      field_name: "Koulutusala tai opintolinja",
      goalLabel: "Opintojen tavoite",
      goal_options: {
        tutkinto: "Tutkinto",
        kurssit: "Suoritin yksittäisiä kursseja",
      },
      graduatedQ: "Suorititko koko tutkinnon?",
      progressQ: "Kuinka suuren osan tutkinnosta suoritit?",
      startLabel: "Opintojen alku",
      endLabel: "Opintojen loppu",
      continues: "Opinto jatkuu edelleen",
      errors: {
        goal_required: "Valitse opintojen tavoite",
        graduated_required: "Valitse kyllä tai ei",
        share_required: "Valitse vaihtoehto",
        year_required: "Syötä vuosi",
        year_invalid: "Anna nelinumeroinen vuosi",
        end_before_start: "Loppuvuosi ei voi olla ennen alkuvuotta",
      },
    },
  },
  kortit: {
    heading: "Luvat ja kortit",
    note: "Voit valita useita vaihtoehtoja.",
    question: "Onko sinulla opintojen lisäksi voimassa olevia pätevyyksiä?",
    options: {
      anniskelupassi: "Anniskelupassi",
      ensiaputodistus_ea1: "Ensiaputodistus EA 1",
      ensiaputodistus_ea2: "Ensiaputodistus EA 2",
      hygieniapassi: "Hygieniapassi",
      ikarajapassi: "Ikärajapassi",
      jarjestyksenvalvojakortti: "Järjestyksenvalvojakortti",
      tulityokortti: "Tulityökortti",
      tyoturvallisuuskortti: "Työturvallisuuskortti",
      muu: "Jokin muu",
    },
    otherLabel: 'Jos vastasit "jokin muu", kirjoita luvan tai kortin tiedot',
  },
  tyokokemus: {
    heading: "Työkokemus",
    formIntro:
      "Merkitse jokainen työkokemus omaan osioonsa. Jos sinulla on samasta työtehtävästä useita työsuhteita samalle työnantajalle tai usealle työnantajalle (esim. keikkatyöt), voit merkitä ne samaan osioon.",
    question: "Onko sinulla työkokemusta?",
    help: "Työkokemukseksi lasketaan kaikki työt, joista sinulla on sopimus. Esimerkiksi palkkatyö, yrittäjyys, työkokeilu tai siviilipalvelus.",
    add: "Lisää työkokemus",
    errors: {
      required: "Valitse vaihtoehto",
    },
    item: {
      title: "Työkokemus",
      label_index: "Kokemus {{index}}",
      remove: "Poista",
      tehtava: "Työtehtävä (viimeisin)",
      tehtavaPatkaTyo: "Työtehtävä",
      tyonantaja: "Työnantaja",
      tyonantajatPatkaTyo: "Työnantajat",
      isPatkaTyo: "Minulla on samasta työtehtävästä useita työsuhteita",
      tyoaikamuotoLabel: "Työaika",
      kokoaikainen: "Kokoaikainen työ",
      osaAikainen: "Osa-aikainen työ",
      startLabel: "Työsuhteen alku",
      startLabelPatkaTyo: "Työsuhteen alku",
      alkuKuukausi: "Kuukausi",
      alkuVuosi: "Vuosi",
      endLabel: "Työsuhteen loppu",
      endLabelPatkaTyo: "Työsuhteen loppu",
      loppuKuukausi: "Kuukausi",
      loppuVuosi: "Vuosi",
      loppuVuosiOptional: "Loppuvuosi (valinnainen)",
      continues: "Työsuhde jatkuu edelleen",
      continuesPatkaTyo: "Työt jatkuvat edelleen",
      kokonaiskestoLabel: "Työn kokonaiskesto",
      kokonaiskestoHelp:
        "Arvioi, kuinka monta kuukautta olet yhteensä tehnyt työtä. Älä laske mukaan työsuhteiden välissä olevia ajanjaksoja. Suuntaa-antava arvio riittää, jos et pysty laskemaan tarkkaa määrää.",
      kokonaiskestoKk: "Kokonaiskesto (kk)",
      errors: {
        required: "Tämä kenttä on pakollinen",
        month_required: "Valitse kuukausi",
        year_required: "Syötä vuosi",
        end_both: "Anna sekä loppukuukausi että loppuvuosi tai jätä molemmat tyhjäksi",
        end_before_start: "Loppuvuosi ei voi olla ennen alkuvuotta",
      },
    },
  },
  months: {
    "1": "Tammikuu",
    "2": "Helmikuu",
    "3": "Maaliskuu",
    "4": "Huhtikuu",
    "5": "Toukokuu",
    "6": "Kesäkuu",
    "7": "Heinäkuu",
    "8": "Elokuu",
    "9": "Syyskuu",
    "10": "Lokakuu",
    "11": "Marraskuu",
    "12": "Joulukuu",
  },
  accessibility: {
    link: "Saavutettavuus",
    title: "Saavutettavuusseloste",
    close: "Poistu",
    loadError: "Saavutettavuusselosteen lataus epäonnistui.",
  },
  yhteenveto: {
    title: "Hienoa! Olet nyt valmis haastatteluun.",
    lead: "Tarkista esitietolomakkeelle syöttämäsi tiedot. Et voi palata esitietolomakkeelle haastattelun aloittamisen jälkeen. Haastattelu suunnitellaan antamiesi tietojen perusteella. Haastattelussa Aimo kysyy sinulta lisäkysymyksiä.",
    cardTitle: "Yhteenveto esitiedoista",
    basicInfo: "Suoritettava tutkinto",
    degree: "Suoritettava tutkinto",
    osaamisala: "Osaamisala",
    tutkintonimike: "Tutkintonimike",
    empty: {
      degree: "Tutkintoa ei ole valittu.",
      opinnot: "Opiskelija ei ole lisännyt opintoja.",
      tyokokemus: "Opiskelija ei ole lisännyt työkokemusta.",
      kortit: "Opiskelija ei ole lisännyt lupia tai kortteja.",
    },
    opinnot: "Opinnot",
    tyokokemus: "Työkokemus",
    tyokokemusKokoaikainen: "Kokoaikainen",
    tyokokemusOsaAikainen: "Osa-aikainen",
    tyokokemusPatkaTyoKesto: "Useita lyhyempiä jaksoja, yhteensä {{kk}} kk",
    tyokokemusJatkuuEdelleen: "jatkuu edelleen",
    suorituksenOsuus: "Suoritettu",
    loading: "Tarkistetaan esitietoja...",
    error: "Tietojen tarkistus epäonnistui.",
    loadError:
      "Yhteenvedon lataaminen epäonnistui. Yritä uudelleen ja jos vika ei korjaannu, ole yhteydessä ylläpitoon.",
    liittyy: "Liittyy",
    saattaaLiittya: "Saattaa liittyä",
    eiLiity: "Ei liity",
    lukioLabel: "Lukio",
    lukioValmistunutLabel: "Ylioppilas",
    perusopetusLabel: "Perusopetus",
    perusopetusValmistunut: "Suoritettu",
    perusopetusOsittain: "Suoritettu osittain",
    perusopetusEiSuoritettu: "Ei suoritettu",
  },
};
