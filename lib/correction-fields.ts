// Champs corrigeables des épisodes d'étude (utilisable côté client).
//
// Liste fermée : tout ce qui n'y figure pas ne se corrige pas depuis
// l'application. La date et l'heure des séances et la check-list de fidélité
// en sont exclues à dessein : elles déterminent les écarts au protocole
// (questionnaire initial après l'exposition, éléments essentiels manquants),
// qu'une correction a posteriori ne doit pas pouvoir effacer. Ces cas
// passent par l'équipe de recherche. Les réponses des patients ne se
// corrigent jamais.

import {
  AE_ACTIONS,
  AE_OUTCOME,
  AE_RELATEDNESS,
  AE_SEVERITY,
} from "./adverse-event-labels";
import {
  FORCE_BANDS,
  PHYSICIAN_CONFIRMATIONS,
  PROTOCOL_LEVELS,
  ZONE_ROLES,
} from "./studies/pelvis-rop";

export const CORRECTION_KINDS = {
  CORRECTION: "Correction d’une erreur de saisie",
  FOLLOW_UP: "Information nouvelle (suivi de l’événement)",
};
export type CorrectionKind = keyof typeof CORRECTION_KINDS;

export type CorrectableField =
  | { label: string; kind: "choice"; options: Record<string, string> }
  | { label: string; kind: "territory" }
  | { label: string; kind: "integer"; min: number; max: number }
  | { label: string; kind: "number"; min: number; max: number; nullable?: boolean }
  | { label: string; kind: "date"; nullable?: boolean };

export interface CorrectableObject {
  label: string;
  kinds: CorrectionKind[];
  fields: Record<string, CorrectableField>;
}

export const CORRECTABLE = {
  TREATMENT_SESSION: {
    label: "Séance",
    kinds: ["CORRECTION"],
    fields: {
      durationMinutes: {
        label: "Durée de la séance (minutes)",
        kind: "integer",
        min: 1,
        max: 240,
      },
    },
  },
  SESSION_ZONE: {
    label: "Zone traitée",
    kinds: ["CORRECTION"],
    fields: {
      territory: { label: "Territoire du catalogue", kind: "territory" },
      protocolLevel: { label: "Niveau du protocole", kind: "choice", options: PROTOCOL_LEVELS },
      zoneRole: { label: "Rôle de la zone", kind: "choice", options: ZONE_ROLES },
      forceBand: { label: "Force appliquée", kind: "choice", options: FORCE_BANDS },
      forceNewtons: {
        label: "Force mesurée (N)",
        kind: "number",
        min: 0.1,
        max: 200,
        nullable: true,
      },
      durationSeconds: {
        label: "Durée de stimulation (secondes)",
        kind: "integer",
        min: 1,
        max: 14400,
      },
    },
  },
  STUDY_ENROLMENT: {
    label: "Inclusion",
    kinds: ["CORRECTION"],
    fields: {
      physicianConfirmation: {
        label: "Confirmation médicale du diagnostic",
        kind: "choice",
        options: PHYSICIAN_CONFIRMATIONS,
      },
      physicianConfirmedOn: { label: "Date de la confirmation médicale", kind: "date" },
    },
  },
  ADVERSE_EVENT: {
    label: "Événement indésirable",
    kinds: ["FOLLOW_UP", "CORRECTION"],
    fields: {
      onsetDate: { label: "Date de début", kind: "date" },
      severity: { label: "Intensité", kind: "choice", options: AE_SEVERITY },
      relatedness: { label: "Lien avec la séance", kind: "choice", options: AE_RELATEDNESS },
      actionTaken: { label: "Mesure prise", kind: "choice", options: AE_ACTIONS },
      outcome: { label: "Évolution", kind: "choice", options: AE_OUTCOME },
      resolvedOn: { label: "Date de résolution", kind: "date", nullable: true },
    },
  },
} satisfies Record<string, CorrectableObject>;

export type CorrectionObject = keyof typeof CORRECTABLE;

export function correctableFields(objectType: CorrectionObject): Record<string, CorrectableField> {
  return CORRECTABLE[objectType].fields;
}

export function fieldLabel(objectType: string, field: string) {
  if (!Object.hasOwn(CORRECTABLE, objectType)) return field;
  const fields = correctableFields(objectType as CorrectionObject);
  return Object.hasOwn(fields, field) ? fields[field].label : field;
}

// Libellé lisible d'une valeur canonique (code, date ISO ou nombre).
export function displayValue(objectType: string, field: string, value: string | null) {
  if (value == null || value === "") return "—";
  if (!Object.hasOwn(CORRECTABLE, objectType)) return value;
  const spec = correctableFields(objectType as CorrectionObject)[field];
  if (!spec) return value;
  if (spec.kind === "choice") return spec.options[value]?.split(" :")[0] ?? value;
  if (spec.kind === "date") return value.split("-").reverse().join("/");
  return value;
}
