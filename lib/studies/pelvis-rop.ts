// Protocole PELVIS-ROP : valeurs de configuration versionnées.
//
// Ce fichier est la source unique des paramètres du protocole utilisés par
// l'application (indications, critères d'éligibilité, instruments par temps,
// calendrier, check-list de fidélité). Toute valeur encore à arbitrer par
// l'équipe de recherche figure dans PENDING_DECISIONS et doit être confirmée
// avant l'inclusion du premier patient réel. Changer une valeur = changer la
// version correspondante.
//
// Vocabulaire : « réflexothérapie » (jamais « réflexologie »). Les niveaux du
// protocole (L1–L4) et les degrés du gradient (0–3) sont deux notions
// distinctes ; le degré n'est jamais saisi par le praticien.

export type StudyIndication =
  | "OAB"
  | "MALE_LUTS_CPPS"
  | "PRIMARY_DYSMENORRHOEA"
  | "FUNCTIONAL_CONSTIPATION";

export type TargetRegion =
  | "LOWER_URINARY_TRACT"
  | "PELVIC_FLOOR"
  | "DISTAL_COLON_RECTUM"
  | "LOWER_GENITAL_TRACT"
  | "PROSTATE";

export type StudyTimepoint =
  | "STUDY_T0"
  | "STUDY_S1"
  | "STUDY_MAIN"
  | "STUDY_FINAL";

export type DiaryType = "BLADDER" | "STOOL" | "CYCLE";

export interface EligibilityItem {
  id: string;
  label: string;
}

export interface StudyIndicationDef {
  label: string;
  targetRegion: TargetRegion;
  // Sexe requis par l'indication, ou null.
  sex: "F" | "M" | null;
  inclusion: EligibilityItem[];
  exclusion: EligibilityItem[];
  instruments: Record<StudyTimepoint, string[]>;
  diaries: DiaryType[];
  // Mesure principale et tâche qui la porte (questionnaire ou carnet).
  primary: {
    instrument: string;
    scale: string;
    task: { kind: StudyTimepoint | "DIARY"; occurrence: number };
  };
}

export const PELVIS_ROP = {
  code: "PELVIS-ROP",
  title: "Registre PELVIS-ROP : troubles fonctionnels pelviens",
  protocolVersion: "pelvis-rop-0.3-brouillon",
  eligibilityVersion: "eligibilite-0.1",
  consentVersion: "consentement-etude-0.2-brouillon",
  scheduleVersion: "calendrier-0.2",
  fidelityVersion: "fidelite-0.1",
  // Traitement : une à trois séances (livre, chapitre 2, 2.2), toutes dans les
  // `courseDays` jours qui suivent la première.
  maxSessions: 3,
  courseDays: 14,
  // Point de décision après chaque séance (livre, chapitre 2, 9.4 : J3-J4).
  postSessionDay: 3,
  // Bilan du critère principal, puis dernier bilan (jours depuis la séance 1).
  mainDay: 21,
  finalDay: 42,
  // Fenêtres en jours autour de chaque échéance : [avant, après].
  windows: {
    STUDY_S1: [0, 2],
    STUDY_POST: [0, 2],
    STUDY_MAIN: [2, 4],
    STUDY_FINAL: [3, 7],
  } as Record<string, [number, number]>,
  // Durée de validité du lien patient d'un épisode d'étude (jours).
  linkLifetimeDays: 120,
  // Délai maximal entre l'inclusion et la première séance (jours).
  maxDaysToFirstSession: 14,
  bladderDiaryDays: 3,
  // Nombre de cycles suivis après la première séance (dysménorrhée).
  followedCycles: 1,
  export: { includeCalendarDates: false },
} as const;

const COMMON_INCLUSION: EligibilityItem[] = [
  { id: "adult", label: "Patient âgé de 18 ans ou plus" },
  {
    id: "autonomous",
    label:
      "Capable de répondre seul aux questionnaires en français, sur téléphone ou ordinateur",
  },
  {
    id: "stable_treatment",
    label:
      "Traitement de fond du trouble inchangé depuis au moins 4 semaines (ou aucun traitement)",
  },
];

const COMMON_EXCLUSION: EligibilityItem[] = [
  {
    id: "red_flag",
    label:
      "Signe d’alerte non exploré par un médecin (sang dans les urines ou les selles, fièvre, perte de poids inexpliquée…)",
  },
  {
    id: "pelvic_cancer",
    label: "Cancer pelvien connu ou en cours de traitement",
  },
  {
    id: "other_trial",
    label: "Participation en cours à une autre étude interventionnelle",
  },
];

const FOLLOW = ["OFF_TARGET", "PSS10", "EQ5D5L"];

// `atMain` : instruments dont la période de rappel tient dans les 3 semaines
// qui suivent la première séance. Les autres (4 semaines, dernier mois,
// dernières règles) mélangeraient l'avant et l'après : ils ne sont repris
// qu'au dernier bilan.
function instrumentsFor(
  symptoms: string[],
  atMain: string[],
): Record<StudyTimepoint, string[]> {
  return {
    STUDY_T0: [...symptoms, ...FOLLOW],
    STUDY_S1: ["CEQ"],
    STUDY_MAIN: [...atMain, "PGIC", "OFF_TARGET", "EQ5D5L"],
    STUDY_FINAL: [...symptoms, "PGIC", ...FOLLOW],
  };
}

export const STUDY_INDICATIONS: Record<StudyIndication, StudyIndicationDef> = {
  OAB: {
    label: "Hyperactivité vésicale (urgenturie, pollakiurie, nycturie)",
    targetRegion: "LOWER_URINARY_TRACT",
    sex: null,
    inclusion: [
      ...COMMON_INCLUSION,
      {
        id: "oab_symptoms",
        label:
          "Urgenturie, avec ou sans fuites, associée à une pollakiurie ou une nycturie, depuis au moins 3 mois",
      },
      {
        id: "uti_excluded",
        label:
          "Infection urinaire écartée par un médecin (bandelette ou ECBU) dans les 3 derniers mois",
      },
    ],
    exclusion: [
      ...COMMON_EXCLUSION,
      { id: "pregnancy", label: "Grossesse en cours ou prévue dans les 6 mois" },
      {
        id: "retention",
        label: "Rétention urinaire connue ou autosondage",
      },
      {
        id: "neuro_bladder",
        label:
          "Maladie neurologique atteignant la vessie (sclérose en plaques, lésion médullaire, Parkinson…)",
      },
      {
        id: "recent_neuromodulation",
        label:
          "Toxine botulique intravésicale (6 mois) ou neuromodulation tibiale ou sacrée (3 mois)",
      },
    ],
    instruments: instrumentsFor(["ICIQ_OAB", "ICIQ_UI_SF", "OABQ_SF"], []),
    diaries: ["BLADDER"],
    // Carnet de 3 jours avant le bilan principal (rangs 4 à 6) : l'OAB-q SF
    // porte sur 4 semaines. À confirmer (PENDING_DECISIONS).
    primary: {
      instrument: "BLADDER_DIARY",
      scale: "urgency",
      task: { kind: "DIARY", occurrence: 6 },
    },
  },
  MALE_LUTS_CPPS: {
    label:
      "Homme : symptômes du bas appareil urinaire ou douleur pelvienne chronique (prostatite chronique de type III)",
    targetRegion: "PROSTATE",
    sex: "M",
    inclusion: [
      ...COMMON_INCLUSION,
      {
        id: "luts_or_cpps",
        label:
          "Symptômes urinaires ou douleur pelvienne présents au moins 3 des 6 derniers mois",
      },
      {
        id: "prostate_assessed",
        label:
          "Cancer de la prostate et infection écartés par un médecin (examen, PSA ou ECBU selon le cas)",
      },
    ],
    exclusion: [
      ...COMMON_EXCLUSION,
      { id: "retention", label: "Rétention urinaire, sonde ou autosondage" },
      {
        id: "recent_prostate_surgery",
        label: "Chirurgie de la prostate ou de la vessie dans les 6 derniers mois",
      },
      {
        id: "neuro_bladder",
        label: "Maladie neurologique atteignant la vessie",
      },
    ],
    instruments: instrumentsFor(["NIH_CPSI", "IPSS"], ["NIH_CPSI"]),
    diaries: ["BLADDER"],
    primary: {
      instrument: "NIH_CPSI",
      scale: "total",
      task: { kind: "STUDY_MAIN", occurrence: 1 },
    },
  },
  PRIMARY_DYSMENORRHOEA: {
    label: "Dysménorrhée primaire",
    targetRegion: "LOWER_GENITAL_TRACT",
    sex: "F",
    inclusion: [
      ...COMMON_INCLUSION,
      {
        id: "regular_cycles",
        label: "Cycles réguliers (21 à 35 jours)",
      },
      {
        id: "painful_periods",
        label:
          "Règles douloureuses depuis l’adolescence, douleur maximale d’au moins 4/10 lors des derniers cycles",
      },
      {
        id: "secondary_excluded",
        label:
          "Cause secondaire (endométriose, adénomyose, fibrome) écartée par un médecin ou une sage-femme",
      },
    ],
    exclusion: [
      ...COMMON_EXCLUSION,
      { id: "pregnancy", label: "Grossesse en cours ou prévue dans les 6 mois" },
      {
        id: "contraception_change",
        label:
          "Changement de contraception hormonale dans les 3 derniers mois ou prévu pendant le suivi",
      },
      { id: "pid", label: "Infection génitale haute en cours ou récente" },
    ],
    instruments: instrumentsFor(["MENSTRUAL_PAIN"], []),
    diaries: ["CYCLE"],
    // Premières règles après la première séance, même après J21.
    primary: {
      instrument: "CYCLE_DIARY",
      scale: "worst_pain",
      task: { kind: "DIARY", occurrence: 1 },
    },
  },
  FUNCTIONAL_CONSTIPATION: {
    label: "Constipation fonctionnelle (critères de Rome IV)",
    targetRegion: "DISTAL_COLON_RECTUM",
    sex: null,
    inclusion: [
      ...COMMON_INCLUSION,
      {
        id: "rome_iv",
        label:
          "Critères de Rome IV remplis sur les 3 derniers mois, début des symptômes depuis au moins 6 mois",
      },
      {
        id: "organic_excluded",
        label:
          "Cause organique écartée par un médecin (examens adaptés à l’âge et aux signes d’alerte)",
      },
    ],
    exclusion: [
      ...COMMON_EXCLUSION,
      { id: "pregnancy", label: "Grossesse en cours ou prévue dans les 6 mois" },
      {
        id: "ibs_predominant",
        label: "Douleur abdominale prédominante (syndrome de l’intestin irritable)",
      },
      { id: "opioids", label: "Constipation induite par les opioïdes" },
      {
        id: "recent_abdominal_surgery",
        label:
          "Chirurgie abdominale dans les 6 derniers mois (hors appendicectomie ou cholécystectomie)",
      },
    ],
    instruments: instrumentsFor(["PAC_SYM", "PAC_QOL"], ["PAC_SYM", "PAC_QOL"]),
    diaries: ["STOOL"],
    primary: {
      instrument: "PAC_SYM",
      scale: "total",
      task: { kind: "STUDY_MAIN", occurrence: 1 },
    },
  },
};

export const STUDY_INDICATION_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(STUDY_INDICATIONS).map(([k, v]) => [k, v.label]),
);

// ---------- Codage des séances d'étude ----------

// Niveaux du protocole (séquence de la séance). Distincts des degrés du
// gradient, qui ne sont jamais saisis.
export const PROTOCOL_LEVELS = {
  L1: "L1 · centres supérieurs",
  L2: "L2 · régulation autonome",
  L3: "L3 · viscéral loco-régional",
  L4: "L4 · viscéro-somatique et émotionnel",
};

export const ZONE_ROLES = {
  CORE: "Zone essentielle du protocole",
  FLEXIBLE: "Zone d’adaptation au patient",
  CONTROL: "Zone hors cible pelvienne",
};

// Bandes de force : seuils à confirmer avec les formateurs (PENDING_DECISIONS).
export const FORCE_BANDS = {
  LIGHT: "Légère (effleurement, pression superficielle)",
  MODERATE: "Modérée (pression ferme et tolérée)",
  FIRM: "Appuyée (pression profonde)",
};

export interface FidelityItem {
  id: string;
  label: string;
  // Élément essentiel : entre dans le calcul de l'adhérence.
  core: boolean;
}

// Check-list de fidélité, version PELVIS_ROP.fidelityVersion (provisoire).
export const FIDELITY_CHECKLIST: FidelityItem[] = [
  {
    id: "safety_check",
    label: "Signes d’alerte et changements de traitement vérifiés avant la séance",
    core: true,
  },
  {
    id: "level_sequence",
    label: "Séquence des niveaux du protocole respectée",
    core: true,
  },
  {
    id: "core_zones",
    label: "Toutes les zones essentielles prévues pour l’indication traitées",
    core: true,
  },
  {
    id: "no_cointervention",
    label: "Aucune autre technique associée pendant la séance",
    core: true,
  },
  {
    id: "duration_range",
    label: "Durée de séance dans la plage prévue par le protocole",
    core: false,
  },
  {
    id: "patient_feedback",
    label: "Ressenti du patient recueilli en fin de séance",
    core: false,
  },
];

export function coreAdherence(answers: Record<string, "oui" | "non">): number {
  const core = FIDELITY_CHECKLIST.filter((i) => i.core);
  return core.filter((i) => answers[i.id] === "oui").length / core.length;
}

export const STUDY_STATUS_LABELS: Record<string, string> = {
  DRAFT: "En préparation",
  RECRUITING: "Inclusions ouvertes",
  LOCKED: "Verrouillée",
};

export const ENROLMENT_STATUS_LABELS: Record<string, string> = {
  ENROLLED: "Inclus, suivi en cours",
  WITHDRAWN: "Sorti de l’étude",
  COMPLETED: "Suivi terminé",
  LOST_TO_FOLLOW_UP: "Perdu de vue",
};

export const PHYSICIAN_CONFIRMATIONS = {
  DOCUMENT: "Courrier ou compte rendu médical consulté",
  REPORTED: "Diagnostic médical rapporté par le patient (médecin identifié)",
};

export const SCREENING_OUTCOME_LABELS = {
  ENROLLED: "Inclus",
  DECLINED: "Éligible, a refusé",
  INELIGIBLE: "Non éligible",
  NOT_APPROACHED: "Éligible, non sollicité",
};

export const SCREENING_REASONS = {
  criteres: "Critère d’éligibilité non rempli",
  confirmation_medicale: "Pas de confirmation médicale disponible",
  temps: "Contrainte de temps ou de calendrier",
  questionnaires: "Ne souhaite pas remplir de questionnaires",
  pas_interesse: "Ne souhaite pas participer",
  autre: "Autre",
};

export const WITHDRAWAL_REASONS = {
  patient: "Décision du patient",
  evenement_indesirable: "Événement indésirable",
  perdu_de_vue: "Perdu de vue",
  investigateur: "Décision de l’investigateur",
  deviation: "Écart majeur au protocole",
  autre: "Autre",
};

export const DATA_RETENTION = {
  KEEP: "Le patient accepte que les données déjà recueillies soient conservées",
  ERASE: "Le patient demande l’exclusion de ses données",
};

export const DEVIATION_LABELS: Record<string, string> = {
  BASELINE_MISSING: "Séance 1 réalisée sans questionnaire initial",
  BASELINE_AFTER_EXPOSURE: "Questionnaire initial rempli après le début de la séance 1",
  BASELINE_DIARY_INCOMPLETE: "Carnet de référence incomplet avant la séance 1",
  FIRST_SESSION_LATE: "Première séance au-delà du délai prévu après l’inclusion",
  SESSION_OUTSIDE_PLAN: "Séance au-delà du nombre ou du délai prévus",
  FIDELITY_CORE_INCOMPLETE: "Éléments essentiels de la séance non réalisés",
};

// Valeurs encore à arbitrer : affichées dans l'administration de l'étude.
export const PENDING_DECISIONS: { key: string; label: string; current: string }[] = [
  {
    key: "eligibility",
    label: "Critères d’inclusion et d’exclusion par indication",
    current: PELVIS_ROP.eligibilityVersion,
  },
  {
    key: "primary",
    label: "Critère principal et instrument par indication",
    current: Object.entries(STUDY_INDICATIONS)
      .map(([k, v]) => `${k} : ${v.primary.instrument}/${v.primary.scale}`)
      .join(" · "),
  },
  {
    key: "course",
    label: "Nombre de séances et dates des bilans",
    current: `1 à ${PELVIS_ROP.maxSessions} séances en ${PELVIS_ROP.courseDays} jours · bilan principal à J${PELVIS_ROP.mainDay} · dernier bilan à J${PELVIS_ROP.finalDay}`,
  },
  {
    key: "bladder",
    label: "Mesure principale de la vessie",
    current: "Carnet de 3 jours (besoins urgents) ; OAB-q SF sur une semaine à étudier",
  },
  {
    key: "windows",
    label: "Fenêtres de recueil autour des échéances",
    current: Object.entries(PELVIS_ROP.windows)
      .map(([k, [b, a]]) => `${k} −${b}/+${a} j`)
      .join(" · "),
  },
  {
    key: "fidelity",
    label: "Check-list de fidélité (éléments essentiels)",
    current: PELVIS_ROP.fidelityVersion,
  },
  {
    key: "forceBands",
    label: "Bandes de force et éventuelle mesure en newtons",
    current: "3 bandes qualitatives, sans seuil chiffré",
  },
  {
    key: "catalogue",
    label: "Catalogue des territoires et degrés du gradient (après le consensus Delphi)",
    current: "catalogue-0.1-brouillon",
  },
  {
    key: "consent",
    label: "Texte d’information et de consentement approuvé par le CPP",
    current: PELVIS_ROP.consentVersion,
  },
];

export function indicationDef(indication: string): StudyIndicationDef | null {
  return Object.hasOwn(STUDY_INDICATIONS, indication)
    ? STUDY_INDICATIONS[indication as StudyIndication]
    : null;
}

export function isPrimaryTask(
  indication: string,
  task: { kind: string; occurrence: number },
): boolean {
  const primary = indicationDef(indication)?.primary.task;
  return primary?.kind === task.kind && primary.occurrence === task.occurrence;
}

export function eligibilityItems(indication: StudyIndication) {
  const def = STUDY_INDICATIONS[indication];
  return [
    ...def.inclusion.map((i) => ({ ...i, kind: "inclusion" as const, expected: "oui" })),
    ...def.exclusion.map((i) => ({ ...i, kind: "exclusion" as const, expected: "non" })),
  ];
}
