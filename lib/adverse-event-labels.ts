// Libellés des événements indésirables (utilisables côté client).

export const AE_SEVERITY = {
  MILD: "Léger : gêne passagère, sans retentissement sur les activités",
  MODERATE: "Modéré : retentissement sur les activités habituelles",
  SEVERE: "Sévère : activités habituelles impossibles",
};

export const AE_RELATEDNESS = {
  NOT_RELATED: "Sans lien avec la séance",
  UNLIKELY: "Lien peu probable",
  POSSIBLE: "Lien possible",
  PROBABLE: "Lien probable",
  CERTAIN: "Lien certain",
};

export const AE_OUTCOME = {
  RECOVERED: "Résolu",
  RECOVERING: "En cours de résolution",
  NOT_RECOVERED: "Non résolu",
  RECOVERED_WITH_SEQUELAE: "Résolu avec séquelles",
  FATAL: "Décès",
  UNKNOWN: "Inconnu",
};

export const AE_ACTIONS = {
  none: "Aucune",
  session_adapted: "Séances adaptées",
  treatment_paused: "Séances interrompues temporairement",
  treatment_stopped: "Séances arrêtées",
  medical_referral: "Orientation vers un médecin",
};

// Critères de gravité (ICH E2A).
export const AE_SERIOUS_CRITERIA = {
  death: "Décès",
  life_threatening: "Mise en jeu du pronostic vital",
  hospitalisation: "Hospitalisation ou prolongation d’hospitalisation",
  disability: "Incapacité ou handicap important ou durable",
  congenital: "Anomalie congénitale",
  medically_important: "Autre événement médicalement important",
};
