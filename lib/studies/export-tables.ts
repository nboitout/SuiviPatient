// Tables de l'export de recherche PELVIS-ROP. La même définition produit les
// en-têtes des fichiers et le dictionnaire des données : ils ne peuvent pas
// diverger. Toute modification de colonne change EXPORT_VERSION.
import { createHash } from "crypto";

export const EXPORT_VERSION = "export-pelvis-rop-1.0";

export type ColumnType = "string" | "code" | "integer" | "number" | "boolean";

export interface ColumnSpec {
  name: string;
  type: ColumnType;
  description: string;
  values?: string;
}

export interface TableSpec {
  file: string;
  description: string;
  columns: ColumnSpec[];
}

export type Cell = string | number | boolean | null | undefined;
export type Row = Record<string, Cell>;

const c = (name: string, type: ColumnType, description: string, values?: string): ColumnSpec => ({
  name,
  type,
  description,
  values,
});

const SUBJECT = c("subject_ref", "code", "Identifiant de recherche du sujet (PR-xxxxxx).");
const DAY = "Jour d’étude : jours écoulés depuis le jour 0 du sujet (négatif avant).";
const TASK = [
  c("task_kind", "code", "Temps de mesure ou carnet.", "STUDY_T0, STUDY_S1, STUDY_POST, DIARY, T0, D2, D21"),
  c("occurrence", "integer", "Rang du recueil répété (carnets), ou numéro de la séance pour STUDY_POST ; 1 sinon."),
  c("diary_type", "code", "Type de carnet.", "BLADDER, STOOL, CYCLE"),
  c("diary_day", "integer", "Jour du carnet mictionnel (1 à 3)."),
];

export const TABLES = {
  subjects: {
    file: "subjects.csv",
    description:
      "Un sujet par ligne. Seuls les sujets ayant donné leur accord de participation, sans opposition à l’utilisation de leurs données, sont exportés.",
    columns: [
      SUBJECT,
      c("investigator_ref", "code", "Investigateur pseudonymisé (INV-xxxxxxxx), stable pour l’étude."),
      c("indication", "code", "Indication de l’étude.", "OAB, MALE_LUTS_CPPS, PRIMARY_DYSMENORRHOEA, FUNCTIONAL_CONSTIPATION"),
      c("target_region", "code", "Région cible de l’indication, pour le degré du gradient."),
      c("protocol_version", "code", "Version du protocole à l’inclusion."),
      c("eligibility_version", "code", "Version de la liste des critères d’éligibilité."),
      c("consent_version", "code", "Version du texte d’accord de participation accepté."),
      c("age_band", "code", "Tranche d’âge déclarée."),
      c("sex", "code", "Sexe déclaré."),
      c("physician_confirmation", "code", "Mode de confirmation médicale du diagnostic.", "DOCUMENT, REPORTED"),
      c("physician_confirmed_day", "integer", `Confirmation médicale. ${DAY}`),
      c("enrolment_day", "integer", `Inclusion. ${DAY}`),
      c("day0_basis", "code", "Jour 0 : première séance, ou inclusion si aucune séance.", "first_session, enrolment"),
      c("first_session_date", "string", "Date calendaire du jour 0 (AAAA-MM-JJ), vide sauf autorisation explicite."),
      c("baseline_submitted_day", "integer", `Questionnaire initial rempli. ${DAY}`),
      c("enrolment_status", "code", "Statut du sujet.", "ENROLLED, WITHDRAWN, COMPLETED, LOST_TO_FOLLOW_UP"),
      c("course_end_day", "integer", `Décision de ne pas faire de nouvelle séance. ${DAY}`),
      c("course_end_reason", "code", "Motif de fin de cure, au point J3-J4.", "GOAL_REACHED, INCOMPLETE, RECONSIDER"),
      c("withdrawal_day", "integer", `Retrait. ${DAY}`),
      c("withdrawal_reason", "code", "Motif du retrait.", "patient, evenement_indesirable, perdu_de_vue, investigateur, deviation, autre"),
      c("data_retention", "code", "Devenir des données en cas de retrait.", "KEEP"),
      c("cycle_length_days", "integer", "Durée habituelle du cycle (dysménorrhée)."),
      c("cycle_anchor_day", "integer", `Début des dernières règles déclaré à l’inclusion. ${DAY}`),
      c("sessions_count", "integer", "Nombre de séances enregistrées."),
    ],
  },
  eligibility: {
    file: "eligibility.csv",
    description: "Réponses à chaque critère d’éligibilité, à l’inclusion.",
    columns: [
      SUBJECT,
      c("eligibility_version", "code", "Version de la liste des critères."),
      c("item_id", "code", "Critère."),
      c("kind", "code", "Nature du critère.", "inclusion, exclusion"),
      c("answer", "code", "Réponse de l’investigateur.", "oui, non"),
    ],
  },
  screening: {
    file: "screening.csv",
    description:
      "Journal de pré-inclusion (diagramme de flux) : tous les patients pré-sélectionnés, sans identifiant.",
    columns: [
      c("investigator_ref", "code", "Investigateur pseudonymisé."),
      c("screened_month", "string", "Mois de pré-sélection (AAAA-MM)."),
      c("indication", "code", "Indication envisagée."),
      c("outcome", "code", "Issue.", "ENROLLED, DECLINED, INELIGIBLE, NOT_APPROACHED"),
      c("reason_code", "code", "Motif de non-inclusion."),
      c("age_band", "code", "Tranche d’âge."),
      c("sex", "code", "Sexe."),
      c("subject_ref", "code", "Sujet correspondant, si inclus et exporté."),
    ],
  },
  sessions: {
    file: "sessions.csv",
    description: "Une ligne par séance de réflexothérapie.",
    columns: [
      SUBJECT,
      c("session_index", "integer", "Numéro de la séance."),
      c("study_day", "integer", DAY),
      c("start_time", "string", "Heure de début (HH:MM, heure de Paris)."),
      c("duration_minutes", "integer", "Durée totale de la séance."),
      c("protocol_version", "code", "Protocole appliqué."),
      c("catalog_version", "code", "Version du catalogue des territoires."),
      c("fidelity_version", "code", "Version de la check-list de fidélité."),
      c("core_adherence", "number", "Part des éléments essentiels réalisés (0 à 1)."),
    ],
  },
  zones: {
    file: "zones.csv",
    description:
      "Une ligne par zone traitée. Le degré du gradient est dérivé du catalogue pour la région cible de l’indication ; il n’est jamais saisi.",
    columns: [
      SUBJECT,
      c("session_index", "integer", "Numéro de la séance."),
      c("sequence", "integer", "Ordre de la zone dans la séance."),
      c("catalog_version", "code", "Version du catalogue."),
      c("territory_code", "code", "Territoire du catalogue."),
      c("gateway", "code", "Porte d’entrée nerveuse.", "TIBIAL_PLANTAR, SURAL, FIBULAR, SAPHENOUS, OCCIPITAL"),
      c("segments", "string", "Segments médullaires du territoire."),
      c("target_region", "code", "Région cible de l’indication du sujet."),
      c("gradient_degree", "integer", "Degré attendu du gradient pour la région cible (0 à 3)."),
      c("protocol_level", "code", "Niveau du protocole.", "L1, L2, L3, L4"),
      c("zone_role", "code", "Rôle de la zone.", "CORE, FLEXIBLE, CONTROL"),
      c("force_band", "code", "Bande de force.", "LIGHT, MODERATE, FIRM"),
      c("force_newtons", "number", "Force mesurée (N), si mesurée."),
      c("duration_seconds", "integer", "Durée de stimulation."),
      c("side", "code", "Côté."),
      c("intensity", "code", "Intensité déclarée."),
    ],
  },
  fidelity: {
    file: "fidelity.csv",
    description: "Réponses à la check-list de fidélité, une ligne par séance et par élément.",
    columns: [
      SUBJECT,
      c("session_index", "integer", "Numéro de la séance."),
      c("fidelity_version", "code", "Version de la check-list."),
      c("item_id", "code", "Élément de la check-list."),
      c("core", "boolean", "Élément essentiel (1) ou non (0)."),
      c("answer", "code", "Réponse.", "oui, non"),
    ],
  },
  item_responses: {
    file: "item_responses.csv",
    description:
      "Réponses des patients, format long. Les réponses en texte libre sont exclues ; les dates déclarées sont converties en jours d’étude.",
    columns: [
      SUBJECT,
      ...TASK,
      c("form_version", "code", "Version du questionnaire composé."),
      c("submitted_day", "integer", `Soumission. ${DAY}`),
      c("item_id", "code", "Item, préfixé par le code de l’instrument (voir items.csv)."),
      c("value", "string", "Valeur ; choix multiples séparés par « | »."),
    ],
  },
  scores: {
    file: "scores.csv",
    description: "Scores calculés à la soumission, selon la version des règles indiquée.",
    columns: [
      SUBJECT,
      ...TASK,
      c("submitted_day", "integer", `Soumission. ${DAY}`),
      c("instrument_code", "code", "Instrument."),
      c("instrument_version", "code", "Version de l’instrument dans l’application."),
      c("scoring_version", "code", "Version des règles de score."),
      c("scale", "code", "Score ou sous-score."),
      c("value", "number", "Valeur ; vide si non calculable."),
      c("missing_items", "integer", "Items manquants."),
    ],
  },
  compliance: {
    file: "compliance.csv",
    description: "Un questionnaire ou carnet attendu par ligne, avec sa fenêtre et son statut.",
    columns: [
      SUBJECT,
      ...TASK,
      c("due_day", "integer", `Date cible. ${DAY}`),
      c("open_day", "integer", `Ouverture de la fenêtre. ${DAY}`),
      c("last_day", "integer", `Dernier jour de la fenêtre (inclus). ${DAY}`),
      c("status", "code", "Statut.", "SCHEDULED, OPEN, COMPLETED, EXPIRED, CANCELLED"),
      c("submitted_day", "integer", `Soumission. ${DAY}`),
      c("in_window", "boolean", "Soumis dans la fenêtre (1) ou non (0)."),
    ],
  },
  adverse_events: {
    file: "adverse_events.csv",
    description: "Événements indésirables. La description en texte libre est exclue.",
    columns: [
      SUBJECT,
      c("ae_index", "integer", "Rang de l’événement pour le sujet."),
      c("onset_day", "integer", `Début. ${DAY}`),
      c("serious", "boolean", "Événement grave (ICH E2A)."),
      c("serious_criteria", "string", "Critères de gravité séparés par « | ».", "death, life_threatening, hospitalisation, disability, congenital, medically_important"),
      c("severity", "code", "Intensité.", "MILD, MODERATE, SEVERE"),
      c("relatedness", "code", "Lien avec la séance.", "NOT_RELATED, UNLIKELY, POSSIBLE, PROBABLE, CERTAIN"),
      c("action_taken", "code", "Mesure prise.", "none, session_adapted, treatment_paused, treatment_stopped, medical_referral"),
      c("outcome", "code", "Évolution.", "RECOVERED, RECOVERING, NOT_RECOVERED, RECOVERED_WITH_SEQUELAE, FATAL, UNKNOWN"),
      c("resolved_day", "integer", `Résolution. ${DAY}`),
      c("session_index", "integer", "Séance précédant l’événement."),
      c("from_alert", "boolean", "Qualifié depuis une alerte automatique."),
    ],
  },
  deviations: {
    file: "deviations.csv",
    description: "Écarts au protocole détectés par l’application.",
    columns: [
      SUBJECT,
      c("code", "code", "Écart.", "BASELINE_MISSING, BASELINE_AFTER_EXPOSURE, BASELINE_DIARY_INCOMPLETE, FIRST_SESSION_LATE, SESSION_OUTSIDE_PLAN, FIDELITY_CORE_INCOMPLETE"),
      c("session_index", "integer", "Séance concernée."),
      c("detected_day", "integer", `Détection. ${DAY}`),
    ],
  },
  corrections: {
    file: "corrections.csv",
    description:
      "Corrections tracées, une ligne par champ modifié. Le motif en texte libre est exclu ; les dates sont converties en jours d’étude.",
    columns: [
      SUBJECT,
      c("object_type", "code", "Donnée corrigée.", "TREATMENT_SESSION, SESSION_ZONE, STUDY_ENROLMENT, ADVERSE_EVENT"),
      c("object_key", "string", "Séance (n), zone (séance.ordre) ou événement (rang)."),
      c("field", "code", "Champ corrigé."),
      c("old_value", "string", "Valeur avant."),
      c("new_value", "string", "Valeur après."),
      c("kind", "code", "Nature.", "CORRECTION, FOLLOW_UP"),
      c("correction_day", "integer", `Correction. ${DAY}`),
    ],
  },
  items: {
    file: "items.csv",
    description: "Items des instruments et carnets : type, bornes et codes de réponse (sans les libellés).",
    columns: [
      c("instrument_code", "code", "Instrument."),
      c("instrument_version", "code", "Version dans l’application."),
      c("scoring_version", "code", "Version des règles de score."),
      c("item_id", "code", "Item, tel qu’il figure dans item_responses.csv."),
      c("type", "code", "Type de réponse."),
      c("min", "number", "Borne basse (numériques)."),
      c("max", "number", "Borne haute (numériques)."),
      c("values", "string", "Codes de réponse séparés par « | »."),
    ],
  },
} satisfies Record<string, TableSpec>;

export type TableName = keyof typeof TABLES;
export const TABLE_ORDER = Object.keys(TABLES) as TableName[];

function cell(value: Cell): string {
  if (value == null) return "";
  if (typeof value === "boolean") return value ? "1" : "0";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(columns: { name: string }[], rows: Row[]): string {
  const lines = [columns.map((col) => col.name).join(",")];
  for (const row of rows) lines.push(columns.map((col) => cell(row[col.name])).join(","));
  return lines.join("\n") + "\n";
}

export function sha256(text: string) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function dictionaryCsv() {
  const rows: Row[] = TABLE_ORDER.flatMap((name) =>
    TABLES[name].columns.map((col: ColumnSpec) => ({
      file: TABLES[name].file,
      column: col.name,
      type: col.type,
      description: col.description,
      values: col.values,
    })),
  );
  return toCsv(
    [{ name: "file" }, { name: "column" }, { name: "type" }, { name: "description" }, { name: "values" }],
    rows,
  );
}

export interface ExportFile {
  name: string;
  content: string;
  rows: number;
  sha256: string;
}

// Empreinte du contenu : ne dépend que des données exportées, pas de la date
// de génération. Deux exports d'une étude verrouillée ont la même empreinte.
export function contentSha(files: ExportFile[]) {
  return sha256(
    [...files]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((f) => `${f.name}:${f.sha256}\n`)
      .join(""),
  );
}

export function manifestCsv(meta: Record<string, Cell>, files: ExportFile[]) {
  const rows: Row[] = [
    ...Object.entries(meta).map(([name, value]) => ({ kind: "meta", name, value })),
    { kind: "meta", name: "content_sha256", value: contentSha(files) },
    ...files.map((f) => ({ kind: "file", name: f.name, rows: f.rows, sha256: f.sha256 })),
  ];
  return toCsv(
    [{ name: "kind" }, { name: "name" }, { name: "value" }, { name: "rows" }, { name: "sha256" }],
    rows,
  );
}

export function exportFile(name: string, content: string, rows: number): ExportFile {
  return { name, content, rows, sha256: sha256(content) };
}
