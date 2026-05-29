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
  preInformation: {
    basicInfoTitle: "Examen som avläggs",
  },
  dialogs: {
    common: {
      cancel: "Avbryt",
    },
    exitSurvey: {
      title: "Vill du verkligen avbryta enkäten?",
      text: "Om du avbryter enkäten eller lämnar sidan sparas inte dina svar. Du måste börja om från början.",
      confirm: "Avbryt och lämna",
    },
    backToPreInfo: {
      title: "Vill du verkligen gå tillbaka till förhandsinformation?",
      text1:
        "Om du går tillbaka till förhandsinformation raderas den pågående intervjun permanent. Du måste börja intervjun från början.",
      cancel: "Fortsätt intervjun",
      confirm: "Gå tillbaka och radera intervjun",
      navButton: "Gå tillbaka till förhandsinformation",
    },
    createReport: {
      title: "Vill du spara svaren och skapa rapporten?",
      text: "Du kan inte återvända till intervjun efter att rapporten har skapats. Om du vill redigera uppgifter måste du starta intervjun från början.",
      confirm: "Spara och skapa rapport",
    },
  },
  button: {
    startInterview: "Starta intervju",
    startSurvey: "Starta enkäten",
  },
  nav: {
    previous: "Föregående",
    next: "Nästa",
    back: "Tillbaka",
    report: "Skapa rapport",
    exit: "Avsluta",
    progress_indicator: "Framstegsmätare",
    step_navigation: "Sidnavigering",
    banner: "Sidhuvud",
    main_content: "Huvudinnehåll",
  },
  status: {
    in_progress: "pågår",
    completed: "klar",
    not_started: "ej påbörjad",
  },
  tutkinto: {
    heading: "Val av examen",
    select: "Välj den examen som du håller på att avlägga",
    loading: "Laddar examina",
    loadError:
      "Det gick inte att ladda examina. Försök igen och om felet kvarstår, kontakta administratören.",
    errors: {
      required: "Välj en examen",
    },
  },
  tietoja: {
    title: "Aimo - Identifiering av kompetens",
    p1: "Användningen av Aimo börjar med att du fyller i förhandsinformationsblanketten. Fyll noggrant i alla uppgifter om din tidigare utbildning och arbetserfarenhet.",
    p2: "I nästa steg intervjuar Aimo dig och preciserar de uppgifter du har gett på förhandsinformationsblanketten. Du kan inte komplettera förhandsinformationsblanketten efter att du har inlett intervjun.",
    p3: "När intervjun avslutas skapar Aimo en kompetensrapport för dig. Du kan använda kompetensrapporten när du planerar din studieväg tillsammans med läraren. Kompetensrapporten hjälper dig också att förstå examenens struktur och att identifiera dina egna styrkor.",
    p4: "När du är klar, kom ihåg att spara rapporten i dina egna filer och dela den med läraren enligt de anvisningar du har fått.",
    start: "Börja",
  },
  stage: {
    Aloitus: "Start",
    Esitiedot: "Förhandsinformation",
    Haastattelu: "Intervju",
  },
  stageStep: {
    Aloitus: "Start",
    Opinnot: "Studier",
    LuvatKortit: "Tillstånd och kort",
    Työkokemus: "Arbetserfarenhet",
  },
  haastattelu: {
    botName: "Aimo",
    typing: "Aimo skriver",
    topicError: "Intervjuämnen kunde inte laddas.",
    suggestionError: "Misslyckades med att hämta förslag",
    send: "Skicka",
    inputPlaceholder: "Skriv ett meddelande...",
    inputHelp: "Tryck Enter för att skicka. Shift+Enter för ny rad.",
    you: "Du",
    ended:
      'Tack för dina svar! Nu har jag fått den information jag behöver om din kompetens. Kom ihåg att till sist klicka på "Skapa rapport"!',
    intro: {
      bubble1:
        "Hej! Jag är Aimo, en AI-assistent. Jag ställer förtydligande frågor om din kompetens.",
      bubble2:
        'Om du inte förstår en fråga eller ämnet känns irrelevant kan du berätta det för mig. Beskriv med egna ord eller skriv till exempel:<ul><li>"Frågan är svår. Kan du formulera den enklare?"</li><li>"Jag tycker att jag redan har svarat på detta. Kan vi gå vidare?"</li></ul>Dina svar behandlas konfidentiellt. Dela ändå inte privat information som inte hör till frågorna.',
    },
    messagesRegion: "Meddelanden",
    composerRegion: "Skriv ett meddelande",
    loading: {
      title: "Förbereder intervjun...",
      note: "Detta kan ta cirka 30 sekunder. Vänta lugnt, stäng inte sidan och ladda den inte om!",
    },
  },
  raportti: {
    loading: {
      title: "Vänta, rapporten skapas...",
      note: "Detta kan ta cirka 90 sekunder. Vänta lugnt, stäng inte sidan och ladda den inte om!",
    },
    errorTitle: "Något gick fel",
    error: "Det gick inte att hämta rapporten",
    retry: "Försök igen",
    loadError:
      "Inläsning av rapporten misslyckades. Försök igen och om felet kvarstår, kontakta administratören.",
    regenerate: "Gör rapporten på nytt",
    done: {
      title: "Klart!",
      opened: "Rapporten har öppnats i en ny flik.",
      reminder:
        "Kom ihåg att spara rapporten genom att öppna den som PDF. Du kan inte återvända till denna vy om du stänger eller laddar om fönstret.",
      newReport:
        "Saknas det uppgifter i rapporten? Du kan skapa en ny rapport genom att gå tillbaka till förhandsinformationsblanketten. Då måste du göra om intervjun med Aimo från början.",
      openReport: "Öppna rapport",
    },
    preview: "Förhandsgranskning (JSON)",
    back: "Gå tillbaka och skapa en ny rapport",
  },
  raporttiPdf: {
    header: {
      subtitle: "Studerandes kompetens i förhållande till examensdelar och målsättningar: rapport",
      degree: "Examen som avläggs",
    },
    title: "Rapport",
    ostuRaporttiTitle: "Aimo-rapport",
    sections: {
      summary: "Sammanfattning",
      aiempi: "Tidigare kompetens",
      compared: "Kompetens i förhållande till examen",
    },
    legend: {
      osaamista: "kompetens",
      jonkinVerran: "viss kompetens",
      eiTunnistettu: "kompetens inte identifierad",
      unit: "examensdel",
    },
    legend_full: {
      osaamista: "Examensdelar där kompetens finns:",
      jonkinVerran: "Examensdelar med viss kompetens:",
      eiTunnistettu: "Examensdelar där kompetens inte identifierats:",
    },
    priorStudies: {
      title: "Studier",
      graduated: "Utexaminerad",
      progress: "Genomfört",
    },
    suoritus: {
      osuus: {
        alle_puolet: "mindre än hälften",
        noin_puolet: "ungefär hälften",
        yli_puolet: "mer än hälften",
      },
    },
    work: {
      title: "Arbetserfarenhet",
    },
    hobbies: {
      title: "Kompetens från fritid och hobbyer",
      empty: "Inte identifierad",
    },
    common: {
      years: "år",
    },
    disclaimer:
      "Denna rapport innehåller en bedömning av den studerandes tidigare kompetens i förhållande till examensdelar. Rapporten tar inte ställning till om tidigare kompetens kan erkännas. Ett eventuellt erkännande avgörs separat.",
    aiNote:
      "Artificiell intelligens har använts för att ta fram rapporten och sammanfattningarna. Det kan förekomma fel i de slutsatser eller beskrivningar som AI genererar.",
    structureMissing: "Struktur saknas.",
    first: {
      org: "Läroanstalt",
      degree: "Examen som avläggs: [examens namn]",
      student: "[Studerandes identifierare]",
      completion: "Intervjun genomfördes helt / Intervjun genomfördes delvis (X svar saknas)",
    },
  },
  common: {
    yes: "Ja",
    no: "Nej",
    retry: "Försök igen",
    required: "obligatorisk",
    error: {
      generic: "Något gick fel. Försök igen.",
    },
  },
  opinnot: {
    heading: "Studier",
    perusKoulu: {
      sectionTitle: "Grundläggande utbildning eller motsvarande studier",
      statusQuestion:
        "Har du avlagt lärokursen i den grundläggande utbildningen eller motsvarande studier?",
      opt_graduated: "Jag har avlagt den grundläggande utbildningen och har ett avgångsbetyg",
      opt_partial: "Jag har delvis avlagt den grundläggande utbildningen",
      opt_none: "Jag har inte alls avlagt den grundläggande utbildningen",
      gradYear: "Avslutningsår",
      locationQuestion: "Var avlade du den grundläggande utbildningen eller motsvarande studier?",
      locationFinland: "I Finland",
      locationAbroad: "Utanför Finland",
    },
    afterBasic: {
      heading: "Studier efter grundskolan",
    },
    jatkoOpinnot: {
      title: "Har du genomfört någon av dessa studier i Finland?",
      description: "Välj alla studier som du har genomfört åtminstone till viss del.",
      options: {
        lukio: "Gymnasium",
        ammatillinenKoulutus: "Yrkesutbildning",
        ammattikorkeakoulu: "Yrkeshögskola",
        yliopisto: "Universitet",
        muu: "Annat",
      },
      otherLabel:
        'Om du svarade "Annat", ange läroanstalt, studiens namn och tidpunkt för genomförandet',
    },
    ulkomailla: {
      sectionTitle: "Studier vid utländsk läroanstalt",
      title: "Har du genomfört studier vid en utländsk läroanstalt?",
      description:
        'Detta avser studier som huvudsakligen genomförts utomlands. Om du huvudsakligen studerat i Finland och endast gjort utbytesstudier utomlands, välj "Nej".',
      typesQuestion: "Har du genomfört någon av dessa studier i ett annat land?",
      typesDescription: "Välj alla studier som du har genomfört åtminstone till viss del.",
      types: {
        lukio: "Studier som motsvarar gymnasium",
        ammatillinen: "Studier som motsvarar yrkesutbildning",
        ammattikorkea: "Studier som motsvarar yrkeshögskola",
        yliopisto: "Studier som motsvarar universitet",
        muu: "Annat",
      },
      ammatillinenDetailsLabel: "Läroanstalt, studiens namn och tidpunkt",
      muuDetailsLabel: "Läroanstalt, studiens namn och tidpunkt",
    },
    errors: {
      peruskouluStatus_required: "Välj ett alternativ",
      grad_year_required: "Avslutningsår saknas",
      grad_year_invalid: "Ange ett giltigt årtal",
      jalkiOpinnot_required: "Välj minst ett alternativ",
      muu_required: "Beskrivning krävs",
      ulkomailla_required: "Välj ja eller nej",
      ulkomailla_kuvaus_required: "Berätta mer om studierna",
      peruskoulu_maa_required: "Välj var du genomförde grundskolan eller motsvarande studier",
      ulkomaan_tyypit_required: "Välj minst en studietyp",
      ulkomaa_lukio_required: "Berätta om gymnasiestudierna i ett annat land",
      ulkomaa_ammatillinen_required: "Berätta om yrkesstudierna i ett annat land",
      ulkomaa_ammattikorkea_required: "Berätta om yrkeshögskolestudierna i ett annat land",
      ulkomaa_yliopisto_required: "Berätta om universitetsstudierna i ett annat land",
      ulkomaa_muu_required: "Berätta om andra studier i ett annat land",
    },
  },
  yliopisto: {
    heading: "Universitetsstudier",
    intro1:
      "Fyll i alla studier du genomförde i Finland. Fyll också i studier som avbröts. Om du inte har intyg tillgängliga, uppskatta tidpunkten så gott du kan.\n\nOm du har studerat flera utbildningar vid universitetet, lägg till en post längst ned på sidan.",
    add: "Lägg till universitetsstudie",
    item: {
      title: "Universitet",
      label_index: "Studie {{index}}",
      remove: "Ta bort",
      field_name: "Fakultet och huvudämne",
      goalLabel: "Studiernas mål",
      goal_options: {
        tutkinto: "Examen",
        kurssit: "Jag genomförde enskilda kurser",
      },
      degreeOrMajor: "Fakultet och huvudämne",
      graduatedQ: "Genomförde du hela examen?",
      gradYear: "Utexamineringsår",
      progressQ: "Hur stor del av examen genomförde du?",
      share: {
        alle_puolet: "Mindre än hälften",
        noin_puolet: "Cirka hälften",
        yli_puolet: "Mer än hälften",
      },
      startLabel: "Studiernas början",
      endLabel: "Studiernas slut",
      continues: "Studierna pågår fortfarande",
      startYear: "Startår",
      endYear: "Slutår",
      endYearOptional: "Slutår",
      errors: {
        required: "Detta fält är obligatoriskt",
        goal_required: "Välj studiernas mål",
        graduated_required: "Välj ja eller nej",
        share_required: "Välj ett alternativ",
        year_required: "Ange år",
        year_invalid: "Ange ett fyrsiffrigt år",
        end_before_start: "Slutår kan inte vara före startår",
      },
    },
  },
  lukio: {
    heading: "Gymnasium",
    graduatedQ: "Blev du student?",
    gradYear: "Utexamineringsår",
    shareQ: "Hur stor del av studierna genomförde du?",
    share: {
      alle_puolet: "Mindre än hälften",
      noin_puolet: "Cirka hälften",
      yli_puolet: "Mer än hälften",
    },
    startYear: "Startår",
    continues: "Studierna pågår fortfarande",
    endYear: "Slutår",
    endYearOptional: "Slutår, om studierna har avslutats (frivilligt)",
    errors: {
      required: "Välj ett alternativ",
      year_required: "Ange år",
      year_invalid: "Ange ett fyrsiffrigt år",
      end_before_start: "Slutår kan inte vara före startår",
    },
  },
  ammatti: {
    heading: "Yrkesutbildning",
    intro1:
      "Fyll i alla studier du genomförde i Finland. Fyll också i studier som avbröts. Om du inte har intyg tillgängliga, uppskatta tidpunkten så gott du kan.\n\nOm du har studerat flera yrkesutbildningar, lägg till en post längst ned på sidan.",
    add: "Lägg till yrkesstudie",
    item: {
      title: "Yrkesutbildning",
      label_index: "Studie {{index}}",
      remove: "Ta bort",
      aste: "Välj de studier du påbörjade",
      aste_options: {
        perustutkinto: "Grundexamen",
        ammattitutkinto: "Yrkesexamen",
        erikoisammattitutkinto: "Specialyrkesexamen",
        tutkinnon_osa: "Examensdel eller flera examensdelar",
      },
      field_name: "Utbildningsområde",
      graduatedQ: "Genomförde du studierna enligt planen?",
      progressQ: "Hur stor del av examen eller studierna genomförde du?",
      startLabel: "Studiernas början",
      endLabel: "Studiernas slut",
      continues: "Studierna pågår fortfarande",
      errors: {
        aste_required: "Välj examensnivå",
      },
    },
  },
  ammattikorkea: {
    heading: "Yrkeshögskolestudier",
    intro1:
      "Fyll i alla studier du genomförde i Finland. Fyll också i studier som avbröts. Om du inte har intyg tillgängliga, uppskatta tidpunkten så gott du kan.\n\nOm du har studerat flera utbildningar vid yrkeshögskola, lägg till en post längst ned på sidan.",
    add: "Lägg till yrkeshögskolestudie",
    item: {
      title: "Yrkeshögskola",
      label_index: "Studie {{index}}",
      remove: "Ta bort",
      field_name: "Utbildningsområde eller studieprogram",
      goalLabel: "Studiernas mål",
      goal_options: {
        tutkinto: "Examen",
        kurssit: "Enskilda kurser",
      },
      degreeOrMajor: "Utbildningsområde eller studieprogram",
      graduatedQ: "Genomförde du hela examen?",
      progressQ: "Hur stor del av examen genomförde du?",
      startLabel: "Studiernas början",
      endLabel: "Studiernas slut",
      continues: "Studierna pågår fortfarande",
      errors: {
        goal_required: "Välj studiernas mål",
        graduated_required: "Välj ja eller nej",
        share_required: "Välj ett alternativ",
        year_required: "Ange år",
        year_invalid: "Ange ett fyrsiffrigt år",
        end_before_start: "Slutåret kan inte vara före startåret",
      },
    },
  },
  kortit: {
    heading: "Tillstånd och kort",
    note: "Du kan välja flera alternativ.",
    question: "Har du giltiga behörigheter utöver studierna?",
    options: {
      anniskelupassi: "Serveringspass",
      ensiaputodistus_ea1: "Första hjälpen-intyg EA 1",
      ensiaputodistus_ea2: "Första hjälpen-intyg EA 2",
      hygieniapassi: "Hygienpass",
      ikarajapassi: "Åldersgränsintyg",
      jarjestyksenvalvojakortti: "Ordningsvaktskort",
      tulityokortti: "Heta arbeten-kort",
      tyoturvallisuuskortti: "Arbetssäkerhetskort",
      muu: "Annat",
    },
    otherLabel: 'Om du svarade "annat", skriv uppgifterna om tillståndet eller kortet',
  },
  tyokokemus: {
    heading: "Arbetserfarenhet",
    formIntro:
      "Ange varje arbetserfarenhet i en egen sektion. Om du har flera arbetsförhållanden i samma arbetsuppgift för samma arbetsgivare eller för flera arbetsgivare (t.ex. gigarbete), kan du ange dem i samma sektion.",
    question: "Har du arbetserfarenhet?",
    help: "Som arbetserfarenhet räknas allt arbete som du har ett avtal för. Till exempel lönearbete, företagande, arbetsprövning eller civiltjänst.",
    add: "Lägg till arbetserfarenhet",
    errors: {
      required: "Välj ett alternativ",
    },
    item: {
      title: "Arbetserfarenhet",
      label_index: "Erfarenhet {{index}}",
      remove: "Ta bort",
      tehtava: "Arbetsuppgift (senaste)",
      tehtavaPatkaTyo: "Arbetsuppgift",
      tyonantaja: "Arbetsgivare",
      tyonantajatPatkaTyo: "Arbetsgivare",
      isPatkaTyo: "Jag har flera arbetsförhållanden i samma arbetsuppgift",
      tyoaikamuotoLabel: "Arbetstid",
      kokoaikainen: "Heltidsarbete",
      osaAikainen: "Deltidsarbete",
      startLabel: "Anställningens början",
      startLabelPatkaTyo: "Anställningens början",
      alkuKuukausi: "Månad",
      alkuVuosi: "År",
      endLabel: "Anställningens slut",
      endLabelPatkaTyo: "Anställningens slut",
      loppuKuukausi: "Månad",
      loppuVuosi: "År",
      loppuVuosiOptional: "Slutår (frivilligt)",
      continues: "Anställningen pågår fortfarande",
      continuesPatkaTyo: "Arbeten pågår fortfarande",
      kokonaiskestoLabel: "Total arbetstid",
      kokonaiskestoHelp:
        "Uppskatta hur många månader du totalt har arbetat. Räkna inte med perioder mellan anställningar. En ungefärlig uppskattning räcker om du inte kan beräkna det exakta antalet.",
      kokonaiskestoKk: "Total varaktighet (månader)",
      errors: {
        required: "Detta fält är obligatoriskt",
        month_required: "Välj månad",
        year_required: "Ange år",
        end_both: "Ange både slutmånad och slutår eller lämna båda tomma",
        end_before_start: "Slutår kan inte vara före startår",
      },
    },
  },
  months: {
    "1": "Januari",
    "2": "Februari",
    "3": "Mars",
    "4": "April",
    "5": "Maj",
    "6": "Juni",
    "7": "Juli",
    "8": "Augusti",
    "9": "September",
    "10": "Oktober",
    "11": "November",
    "12": "December",
  },
  accessibility: {
    link: "Tillgänglighet",
    title: "Tillgänglighetsutlåtande",
    close: "Stäng",
    loadError: "Det gick inte att ladda tillgänglighetsutlåtandet.",
  },
  yhteenveto: {
    title: "Bra! Du är nu redo för intervjun.",
    lead: "I intervjun ställer Aimo ytterligare frågor. Kontrollera uppgifterna du har angett i förhandsinformationsblanketten. Intervjun planeras utifrån de uppgifter du har gett. Du kan inte återvända till förhandsinformationsblanketten efter att du har påbörjat intervjun.",
    cardTitle: "Sammanfattning av förhandsinformation",
    basicInfo: "Examen som avläggs",
    degree: "Examen som avläggs",
    empty: {
      degree: "Ingen examen vald.",
      opinnot: "Du har inte lagt till studier.",
      tyokokemus: "Du har inte lagt till arbetserfarenhet.",
      kortit: "Du har inte lagt till tillstånd eller kort.",
    },
    opinnot: "Studier",
    tyokokemus: "Arbetserfarenhet",
    tyokokemusKokoaikainen: "Heltid",
    tyokokemusOsaAikainen: "Deltid",
    tyokokemusPatkaTyoKesto: "Flera kortare perioder, totalt {{kk}} månader",
    tyokokemusJatkuuEdelleen: "pågår fortfarande",
    suorituksenOsuus: "Genomfört",
    loading: "Kontrollerar förhandsinformation...",
    error: "Kontrollen av uppgifterna misslyckades.",
    loadError:
      "Inläsning av sammanfattningen misslyckades. Försök igen och om felet kvarstår, kontakta administratören.",
    liittyy: "Relaterar",
    saattaaLiittya: "Kan relatera",
    eiLiity: "Relaterar inte",
    lukioLabel: "Gymnasium",
    lukioValmistunutLabel: "Studentexamen",
    perusopetusLabel: "Grundläggande utbildning",
    perusopetusValmistunut: "Genomförd",
    perusopetusOsittain: "Delvis genomförd",
    perusopetusEiSuoritettu: "Inte genomförd",
  },
};
