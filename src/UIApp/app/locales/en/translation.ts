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
      title: "No access",
      body: "Your account does not have permission to use Aimo. If you believe this is a mistake, please contact your administrator. You can also sign out and try with a different account.",
    },
    notFound: {
      title: "404",
      body: "The requested page was not found.",
    },
    generic: {
      title: "Something went wrong",
      body: "An unexpected error occurred. Please try again.",
    },
    backToHome: "Back to home",
  },
  preInformation: {
    basicInfoTitle: "Qualification being completed",
  },
  dialogs: {
    common: {
      cancel: "Cancel",
    },
    exitSurvey: {
      title: "Are you sure you want to interrupt the survey?",
      text: "If you interrupt the survey or leave the page, your answers won’t be saved. You will need to start the whole survey over.",
      confirm: "Interrupt and leave",
    },
    backToPreInfo: {
      title: "Are you sure you want to return to pre-information?",
      text1:
        "If you return to pre-information, the current interview will be permanently deleted. You will need to restart the interview.",
      cancel: "Continue interview",
      confirm: "Return and delete interview",
      navButton: "Return to pre-information",
    },
    createReport: {
      title: "Do you want to save answers and create the report?",
      text: "You cannot return to the interview after the report has been created. If you want to edit information, you will need to start the interview from scratch.",
      confirm: "Save and create report",
    },
    tallennaKysely: {
      title: "Leave the survey?",
      text: "Your answers are saved automatically, so you can continue an unfinished survey later from My Information.",
      exit: "Leave",
    },
    tallennusEpaonnistui: {
      title: "Saving failed",
      text: "Your most recent changes could not be saved. You can try again or leave, in which case the latest changes will be lost. Previously saved answers are kept.",
      exitWithoutSave: "Leave without saving",
      retry: "Try again",
    },
    korvaaLuonnos: {
      title: "Replace the existing draft?",
      text: "You already have a saved unfinished survey. Starting a new one will permanently remove the previous draft.",
      confirm: "Start new and replace",
    },
    korvaaRaportti: {
      title: "Replace the previous report?",
      text: "You already have a previously created report. Starting a new survey and completing it will permanently replace the previous report.",
      confirm: "Start a new survey",
    },
  },
  button: {
    startInterview: "Start Interview",
    startSurvey: "Start the survey",
  },
  nav: {
    previous: "Previous",
    next: "Next",
    back: "Back",
    report: "Create report",
    exit: "Exit",
    progress_indicator: "Progress indicator",
    step_navigation: "Page navigation",
    banner: "Header",
    main_content: "Main content",
    adminLink: "Open the admin interface in a new tab",
  },
  status: {
    in_progress: "in progress",
    completed: "completed",
    not_started: "not started",
  },
  tutkinto: {
    heading: "Select qualification",
    select: "Select the qualification you are currently completing",
    search: "Search qualification",
    searchPlaceholder: "Type the qualification or job title name",
    noMatches: "No qualifications match your search.",
    noneConfigured: "No qualifications have been defined. Please contact the system administrator.",
    voimaantulo: "In force from: {{date}}",
    avaaEperusteet: "Open in ePerusteet",
    avaaTotsu: "Open implementation plan",
    reload: "Reload degrees",
    profiiliHeading: "Profile *",
    profiiliPlaceholder: "Select profile",
    osaamisalaHeading: "Competence area *",
    osaamisalaPlaceholder: "Select competence area",
    osaamisalaNotYet: "Not selected yet",
    tutkintonimikeHeading: "Qualification title *",
    tutkintonimikePlaceholder: "Select qualification title",
    tutkintonimikeNotYet: "Not selected yet",
    loading: "Loading qualifications",
    loadError:
      "Failed to load qualifications. Please try again, and if the problem persists, contact the administrator.",
    errors: {
      required: "Please select a qualification",
      profiiliRequired: "Please select a profile",
      osaamisalaRequired:
        "Please select a competence area (\u201cNot selected yet\u201d is also a valid choice)",
      tutkintonimikeRequired: "Please select a qualification title",
    },
  },
  aloitus: {
    title: "Aimo - AI M\u00e4 osaan!",
    welcome:
      "Welcome to the Aimo application! With Aimo, you can find out what prior competence you have and how that competence relates to the qualification you are now starting.",
    upnIntro: "You are signed in as:",
    continue: "Continue",
    languageGroupLabel: "Language selection",
  },
  omatTiedot: {
    title: "My information",
    startNew: "Start a new survey",
    loadError:
      "Could not load your information. The service may be temporarily unavailable. Please try again in a moment.",
    cards: {
      osaamisala: "Competence area: {{name}}",
      luonnos: {
        heading: "Unfinished survey",
        updatedAt: "Updated {{date}}",
        expiresAt: "Removed on {{date}}",
        continue: "Continue survey",
      },
      raportti: {
        heading: "Previous report",
        createdAt: "Created {{date}}",
        expiresAt: "Removed on {{date}}",
        open: "Open report",
      },
    },
  },
  aloitaKysely: {
    title: "Start the survey",
    languageHeading: "Choose the language for the survey",
    lockWarning:
      "Note: when you start the survey, the language is locked for the whole survey. The report will eventually be available in all languages through automatic translations.",
    start: "Start",
  },
  esitaytto: {
    ilmoitus:
      "Your background information has been prefilled from your previous survey. Check the information and edit it if needed.",
    ilmoitusPaivalla:
      "Your background information has been prefilled from your previous survey on {{paiva}}. Check the information and edit it if needed.",
    sulje: "Close notification",
  },
  opintopolku: {
    heading: "Fetch information from My Studyinfo",
    intro:
      'You can fetch your study records directly from <palvelu>My Studyinfo</palvelu>. Log in to the service and create a link to your own data. Copy the link into the field below and select "Fetch information". The application automatically fills in the study records available via the link. Check the information and fill in any missing details if needed.',
    aiemminHaettu:
      "Your study records were fetched from My Studyinfo on {{paiva}}. If they have changed since then, fetch them again.",
    helpLink: "Instructions for creating a sharing link",
    helpLinkUrl: "https://opintopolku.fi/oma-opintopolku/",
    linkLabel: "My Studyinfo link",
    linkPlaceholder: "https://opintopolku.fi/koski/opinnot/...",
    linkValidationError:
      "Check the link. It must start with https://opintopolku.fi/koski/opinnot/ and contain a valid identifier.",
    fetch: "Fetch information",
    clear: "Clear form",
    cancel: "Cancel",
    reportSource: "Source: My Studyinfo",
    koulutustyyppi: {
      peruskoulu: "Comprehensive school",
      ammatillinenKoulutus: "Vocational education",
      lukio: "Upper secondary school",
      ammattikorkeakoulu: "University of applied sciences",
      yliopisto: "University",
    },
    riviTila: {
      valmistunut: "Graduated",
      kesken: "In progress",
      keskeytynyt: "Discontinued",
      osittain: "Partially completed",
    },
    suorituksenOsuus: {
      alle_puolet: "Less than half completed",
      noin_puolet: "About half completed",
      yli_puolet: "More than half completed",
    },
    status: {
      loading: "Fetching information from My Studyinfo…",
      success: {
        title: "Information fetched successfully",
        subTitle: "Fetched study records:",
        skipped: "Skipped records: {{lista}}",
      },
      error: {
        title: "Could not fetch the information",
        vanhentunut:
          "The link has expired or is invalid. Please create a new sharing link in My Studyinfo and try again.",
        validointi:
          "The link is not valid. Please check that you pasted the correct My Studyinfo sharing link.",
        verkko:
          "The information could not be fetched due to a connection problem. Please try again shortly.",
        skeema:
          "The data received from the service could not be read. Please try again or fill in the information manually.",
        tuntematon:
          "Could not fetch the information. Please try again or fill in the information manually.",
      },
    },
    clearConfirm: {
      title: "Clear the form?",
      text: "The fetched study records will be removed and you will need to fetch them again if needed.",
      confirm: "Clear",
    },
  },
  userMenu: {
    openMenu: "Open user menu",
    languageHeading: "Language",
    logout: "Sign out",
  },
  autosave: {
    saved: "Saved",
    failed: "Saving failed",
  },
  snackbar: {
    logoutComingSoon: "Sign-out is simulated — this feature is not yet enabled.",
  },
  tietoja: {
    title: "Aimo - Recognition of Competence",
    p1: "Using Aimo begins with filling in the pre-information form. Carefully complete all the information about your previous education and work experience.",
    p2: "At the next stage, Aimo interviews you and clarifies the information you have provided on the pre-information form. You cannot add to the pre-information form once you have started the interview, but the information you have provided is saved in the Aimo application.",
    p3: "When the interview ends, Aimo creates a competence report for you. You can use the competence report to plan your study path together with your teacher. The competence report also helps you understand the structure of the qualification and identify your own strengths.",
    p4: "When you are finished, remember to save the report to your own files and share it with your teacher according to the instructions you have received. Your latest report is saved in the Aimo application.",
    start: "Start",
  },
  stage: {
    Aloitus: "Start",
    Esitiedot: "Pre-information",
    Haastattelu: "Interview",
  },
  stageStep: {
    Aloitus: "Start",
    SuoritettavaTutkinto: "Qualification being completed",
    Opinnot: "Studies",
    LuvatKortit: "Licences and cards",
    Työkokemus: "Work experience",
  },
  haastattelu: {
    botName: "Aimo",
    typing: "Aimo is typing",
    topicError: "Interview topics could not be loaded.",
    suggestionError: "Failed to fetch suggestion",
    loadError:
      "Starting the interview failed. Please try again, and if the problem persists, contact the administrator.",
    send: "Send",
    inputPlaceholder: "Type a message...",
    inputHelp: "Press Enter to send. Shift+Enter for a new line.",
    you: "You",
    ended:
      'Thank you for your answers! I now have the information I need about your competence. Remember to click "Create report" at the end!',
    intro: {
      bubble1:
        "Hi! I'm Aimo, an AI assistant. I'll ask clarifying questions about your competence.",
      bubble2:
        "If you don't understand a question or the topic feels irrelevant, you can tell me. Describe it in your own words or write, for example:<ul><li>\"The question is difficult. Could you phrase it more simply?\"</li><li>\"I think I've already answered this. Can we move on?\"</li></ul>Your answers will be handled confidentially. However, please don't share private information that isn't related to the questions.",
    },
    messagesRegion: "Messages",
    composerRegion: "Write a message",
    loading: {
      title: "Preparing the interview...",
      note: "This may take around 30 seconds. Please wait; do not close or reload the page!",
    },
  },
  raportti: {
    loading: {
      title: "Please wait, generating your report...",
      titleStored: "Opening report...",
      note: "This may take around 90 seconds. Please wait; do not close or reload the page!",
    },
    errorTitle: "Something went wrong",
    error: "Failed to fetch report",
    retry: "Try again",
    loadError:
      "Loading the report failed. Please try again, and if the problem persists, contact the administrator.",
    regenerate: "Make the report again",
    done: {
      title: "Done!",
      opened: "The report has been opened in a new tab.",
      reminder:
        "On this page you can explore your Aimo report. You can open the report as a PDF and save it to your own files. Your latest report is saved in the Aimo application.",
      newReport:
        "Is information missing from the report? You can create a new report by returning to the pre-information form. You will then need to restart the interview with Aimo from the beginning.",
      openReport: "Open report",
    },
    preview: "Preview (JSON)",
    back: "Go back and create a new report",
    pdf: {
      avaaTiedostonaTitle: "Open as file",
      kieliLabel: "Language",
      kieliOptions: {
        fi: "Finnish",
        sv: "Swedish",
        en: "English",
      },
      alkuperaisenKielenHuomautus:
        "The AI-generated analyses are translated automatically into the selected language from the original interview language ({{alkuperainenKieli}}), so individual expressions may differ slightly.",
    },
  },
  raporttiPdf: {
    header: {
      subtitle: "Student competence in relation to qualification units and competence targets",
      degree: "Qualification",
      osaamisala: "Competence area",
      osaamisalaEiValittu: "Not selected yet",
      tutkintonimike: "Qualification title",
    },
    title: "Report",
    ostuRaporttiTitle: "Aimo Report",
    sections: {
      summary: "Summary",
      aiempi: "Prior learning",
      compared: "Competence in relation to the qualification",
    },
    osaamisalaEiValittuHuomautus:
      "The competence area has not been selected yet, so the report shows the mandatory qualification units of all competence areas. The student will ultimately complete the units of one competence area, so the total number of competence points exceeds the scope of the qualification.",
    legend: {
      osaamista: "competence",
      jonkinVerran: "some competence",
      eiTunnistettu: "no recognised competence",
      unit: "qualification units",
    },
    legend_full: {
      osaamista: "Units with competence:",
      jonkinVerran: "Units with some competence:",
      eiTunnistettu: "Units with no recognised competence:",
    },
    analyysiKategoriat: {
      tyokokemus: "Work experience",
      opinnot: "Studies",
      harrastukset: "Hobbies",
    },
    yto: {
      lahteet: "Recognition of the common units is based on: {{lahteet}}.",
      lahdeTyyppi: {
        lukio: "Upper secondary studies",
        ammatillinen_pt: "Vocational upper secondary qualification",
      },
      valmistui: "graduated {{vuosi}}",
      aloitettu: "started {{vuosi}}",
      taydennysSelite:
        "the competence matches this sub-area, but some of the objectives remain to be completed",
      tunnistamattaHuomautus:
        "Aimo recognises competence related to common units only from upper secondary school studies or previous studies for a vocational upper secondary qualification, if the information has been imported via the My Studyinfo service.",
    },
    priorStudies: {
      title: "Studies",
      graduated: "Graduated",
      progress: "Completed",
    },
    suoritus: {
      osuus: {
        alle_puolet: "less than half",
        noin_puolet: "about half",
        yli_puolet: "more than half",
      },
    },
    work: {
      title: "Work experience",
    },
    hobbies: {
      title: "Competence gained in free time and hobbies",
      empty: "Not recognised",
    },
    common: {
      years: "years",
    },
    disclaimer:
      "This report contains an assessment of the student's prior learning in relation to the qualification units. The report does not judge whether prior competence can be accredited. Possible accreditation is decided separately.",
    aiNote:
      "Artificial intelligence was used to prepare the report and summaries. There may be errors in the inferences or descriptions generated by AI.",
    structureMissing: "Structure missing.",
    first: {
      org: "Provider",
      degree: "Qualification being completed: [qualification name]",
      student: "[Student identifier]",
      completion: "Interview completed fully / Interview partially completed (X answers missing)",
    },
  },
  common: {
    yes: "Yes",
    no: "No",
    retry: "Try again",
    required: "required",
    opensInNewTab: "opens in a new tab",
    eiArkaluonteisiaTietoja: "Do not enter health information or other sensitive information.",
    error: {
      generic: "Something went wrong. Please try again.",
    },
  },
  opinnot: {
    heading: "Studies",
    perusKoulu: {
      sectionTitle: "Basic education or equivalent studies",
      statusQuestion: "Have you completed the basic education syllabus or equivalent studies?",
      opt_graduated: "I have completed basic education and have a school-leaving certificate",
      opt_partial: "I have partially completed basic education",
      opt_none: "I have not completed basic education at all",
      gradYear: "Year of completion",
      locationQuestion: "Where did you complete basic education or equivalent studies?",
      locationFinland: "In Finland",
      locationAbroad: "Outside Finland",
    },
    afterBasic: {
      heading: "Studies after comprehensive school",
    },
    jatkoOpinnot: {
      title: "Have you completed any of these studies in Finland?",
      description: "Select all that you have studied at least to some extent.",
      options: {
        lukio: "Upper secondary school",
        ammatillinenKoulutus: "Vocational education",
        ammattikorkeakoulu: "University of applied sciences",
        yliopisto: "University",
        muu: "Other",
      },
      otherLabel:
        'If you answered "Other", provide the educational institution, the name of the study and the time when it was completed',
    },
    ulkomailla: {
      sectionTitle: "Studies in a foreign educational institution",
      title: "Have you completed studies in a foreign educational institution?",
      description:
        'This refers to studies that were mainly completed abroad. If you mainly studied in Finland and only completed an exchange period abroad, select "No".',
      typesQuestion: "Have you completed any of these studies in another country?",
      typesDescription: "Select all studies that you have completed at least to some extent.",
      types: {
        lukio: "Studies equivalent to upper secondary school",
        ammatillinen: "Studies equivalent to vocational education",
        ammattikorkea: "Studies equivalent to UAS studies",
        yliopisto: "Studies equivalent to university",
        muu: "Other",
      },
      ammatillinenDetailsLabel: "Institution, name of the study and period of study",
      muuDetailsLabel: "Institution, name of the study and period of study",
    },
    errors: {
      peruskouluStatus_required: "Please choose an option",
      grad_year_required: "Year of completion is required",
      grad_year_invalid: "Enter a valid year",
      jalkiOpinnot_required: "Select at least one option",
      muu_required: "Description is required",
      ulkomailla_required: "Please select yes or no",
      ulkomailla_kuvaus_required: "Please describe the studies",
      peruskoulu_maa_required:
        "Please choose where you completed comprehensive school or equivalent studies",
      ulkomaan_tyypit_required: "Select at least one type of study",
      ulkomaa_lukio_required: "Describe the upper secondary studies completed in another country",
      ulkomaa_ammatillinen_required: "Describe the vocational studies completed in another country",
      ulkomaa_ammattikorkea_required: "Describe the UAS studies completed in another country",
      ulkomaa_yliopisto_required: "Describe the university studies completed in another country",
      ulkomaa_muu_required: "Describe the other studies completed in another country",
    },
  },
  yliopisto: {
    heading: "University studies",
    intro1:
      "Fill in all studies you completed in Finland. Also fill in studies that remained unfinished. If you do not have certificates available, estimate the time period as best you can.\n\nIf you studied multiple programmes or degrees at a university, add a new entry below.",
    add: "Add university study",
    item: {
      title: "University",
      label_index: "Study {{index}}",
      remove: "Remove",
      field_name: "Faculty and major subject",
      goalLabel: "Study goal",
      goal_options: {
        tutkinto: "Degree",
        kurssit: "I completed individual courses",
      },
      degreeOrMajor: "Faculty and major subject",
      graduatedQ: "Did you complete the entire degree?",
      gradYear: "Year of graduation",
      progressQ: "How much of the degree did you complete?",
      share: {
        alle_puolet: "Less than half",
        noin_puolet: "About half",
        yli_puolet: "More than half",
      },
      startLabel: "Start of studies",
      endLabel: "End of studies",
      continues: "Studies are still continuing",
      startYear: "Start year",
      endYear: "End year",
      endYearOptional: "End year",
      errors: {
        required: "This field is required",
        goal_required: "Please select a study goal",
        graduated_required: "Please select yes or no",
        share_required: "Please select an option",
        year_required: "Enter a year",
        year_invalid: "Enter a four-digit year",
        end_before_start: "End year cannot be before start year",
      },
    },
  },
  lukio: {
    heading: "Upper secondary school",
    graduatedQ: "Did you graduate (matriculation exam)?",
    gradYear: "Year of graduation",
    shareQ: "How much of the studies did you complete?",
    share: {
      alle_puolet: "Less than half",
      noin_puolet: "About half",
      yli_puolet: "More than half",
    },
    startYear: "Start year",
    continues: "Studies are still continuing",
    endYear: "End year",
    endYearOptional: "End year, if studies have ended (optional)",
    errors: {
      required: "Please select an option",
      year_required: "Enter a year",
      year_invalid: "Enter a four-digit year",
      end_before_start: "End year cannot be before start year",
    },
  },
  ammatti: {
    heading: "Vocational education",
    intro1:
      "Fill in all studies you completed in Finland. Also fill in studies that remained unfinished. If you do not have certificates available, estimate the time period as best you can.\n\nIf you studied multiple vocational programmes, add another entry at the bottom of the page.",
    add: "Add vocational study",
    item: {
      title: "Vocational education",
      label_index: "Study {{index}}",
      remove: "Remove",
      aste: "Select the studies you started",
      aste_options: {
        perustutkinto: "Basic qualification",
        ammattitutkinto: "Further qualification",
        erikoisammattitutkinto: "Specialist qualification",
        tutkinnon_osa: "One or more qualification units",
      },
      field_name: "Field of study",
      graduatedQ: "Did you complete the studies as planned?",
      progressQ: "How much of the qualification or studies did you complete?",
      startLabel: "Start of studies",
      endLabel: "End of studies",
      continues: "Studies are still continuing",
      errors: {
        aste_required: "Select qualification level",
      },
    },
  },
  ammattikorkea: {
    heading: "UAS studies",
    intro1:
      "Fill in all studies you completed in Finland. Also fill in studies that remained unfinished. If you do not have certificates available, estimate the time period as best you can.\n\nIf you studied multiple programmes at a university of applied sciences, add another entry at the bottom of the page.",
    add: "Add university of applied sciences study",
    item: {
      title: "University of applied sciences",
      label_index: "Study {{index}}",
      remove: "Remove",
      field_name: "Field of study or programme",
      goalLabel: "Study objective",
      goal_options: {
        tutkinto: "Degree",
        kurssit: "Individual courses",
      },
      graduatedQ: "Did you complete the entire degree?",
      progressQ: "How much of the degree did you complete?",
      startLabel: "Start of studies",
      endLabel: "End of studies",
      continues: "Studies are still continuing",
      errors: {
        goal_required: "Select the study objective",
        graduated_required: "Select yes or no",
        share_required: "Select an option",
        year_required: "Enter a year",
        year_invalid: "Enter a four-digit year",
        end_before_start: "End year cannot be before start year",
      },
    },
  },
  kortit: {
    heading: "Licences and cards",
    note: "You can select multiple options.",
    question: "Do you have valid qualifications in addition to your studies?",
    options: {
      anniskelupassi: "Alcohol serving permit",
      ensiaputodistus_ea1: "First aid certificate EA 1",
      ensiaputodistus_ea2: "First aid certificate EA 2",
      hygieniapassi: "Hygiene passport",
      ikarajapassi: "Age limit passport",
      jarjestyksenvalvojakortti: "Security steward licence",
      tulityokortti: "Hot work card",
      tyoturvallisuuskortti: "Occupational safety card",
      muu: "Other",
    },
    otherLabel: 'If you answered "other", enter the details of the licence or card',
  },
  tyokokemus: {
    heading: "Work experience",
    formIntro:
      "Enter each work experience in its own section. If you have several employment relationships in the same job for the same employer or for multiple employers (for example, gig work), you can enter them in the same section.",
    question: "Do you have work experience?",
    help: "Work experience includes all work for which you have an agreement. For example, paid work, entrepreneurship, work try-out or civilian service.",
    add: "Add work experience",
    errors: {
      required: "Select an option",
    },
    item: {
      title: "Work experience",
      label_index: "Experience {{index}}",
      remove: "Remove",
      tehtava: "Job title (latest)",
      tehtavaPatkaTyo: "Job title",
      tyonantaja: "Employer",
      tyonantajatPatkaTyo: "Employers",
      isPatkaTyo: "I have several employment relationships in the same job",
      tyoaikamuotoLabel: "Working time",
      kokoaikainen: "Full-time work",
      osaAikainen: "Part-time work",
      startLabel: "Start of employment",
      startLabelPatkaTyo: "Start of employment",
      alkuKuukausi: "Month",
      alkuVuosi: "Year",
      endLabel: "End of employment",
      endLabelPatkaTyo: "End of employment",
      loppuKuukausi: "Month",
      loppuVuosi: "Year",
      loppuVuosiOptional: "End year (optional)",
      continues: "Employment is still continuing",
      continuesPatkaTyo: "Work is still continuing",
      kokonaiskestoLabel: "Total duration of work",
      kokonaiskestoHelp:
        "Estimate how many months you have worked in total. Do not count periods between jobs. A rough estimate is sufficient if you cannot calculate the exact amount.",
      kokonaiskestoKk: "Total duration (months)",
      errors: {
        required: "This field is required",
        month_required: "Select a month",
        year_required: "Enter a year",
        end_both: "Provide both end month and end year or leave both empty",
        end_before_start: "End year cannot be before start year",
      },
    },
  },
  months: {
    "1": "January",
    "2": "February",
    "3": "March",
    "4": "April",
    "5": "May",
    "6": "June",
    "7": "July",
    "8": "August",
    "9": "September",
    "10": "October",
    "11": "November",
    "12": "December",
  },
  accessibility: {
    link: "Accessibility",
    title: "Accessibility Statement",
    close: "Close",
    loadError: "Failed to load accessibility statement.",
  },
  yhteenveto: {
    title: "Great! You're now ready for the interview.",
    lead: "Check the information you entered on the pre-information form. You cannot return to the pre-information form after starting the interview. The interview is planned based on the information you have provided. In the interview, Aimo will ask you additional questions.",
    cardTitle: "Summary of pre-information",
    basicInfo: "Qualification being completed",
    degree: "Qualification being completed",
    osaamisala: "Competence area",
    tutkintonimike: "Qualification title",
    empty: {
      degree: "No qualification selected.",
      opinnot: "The student has not added studies.",
      tyokokemus: "The student has not added work experience.",
      kortit: "The student has not added licences or cards.",
    },
    opinnot: "Studies",
    tyokokemus: "Work experience",
    tyokokemusKokoaikainen: "Full-time",
    tyokokemusOsaAikainen: "Part-time",
    tyokokemusPatkaTyoKesto: "Multiple shorter periods, total {{kk}} months",
    tyokokemusJatkuuEdelleen: "continues",
    suorituksenOsuus: "Completed",
    loading: "Checking pre-information...",
    error: "Pre-information check failed.",
    loadError:
      "Loading the summary failed. Please try again, and if the problem persists, contact the administrator.",
    liittyy: "Related",
    saattaaLiittya: "May be related",
    eiLiity: "Not related",
    lukioLabel: "Upper secondary school",
    lukioValmistunutLabel: "Matriculation examination",
    perusopetusLabel: "Basic education",
    perusopetusValmistunut: "Completed",
    perusopetusOsittain: "Partially completed",
    perusopetusEiSuoritettu: "Not completed",
  },
};
