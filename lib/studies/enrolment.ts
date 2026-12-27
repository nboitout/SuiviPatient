// Validation stricte de l'inclusion et du journal de pré-inclusion.
import { AGE_BANDS } from "../questionnaires";
import {
  choice,
  dateOnly,
  fail,
  integer,
  object,
  readJson,
  RegistryValidationError,
} from "../registry";
import {
  eligibilityItems,
  PHYSICIAN_CONFIRMATIONS,
  SCREENING_REASONS,
  STUDY_INDICATIONS,
  type StudyIndication,
} from "./pelvis-rop";

export interface EnrolmentInput {
  studyIndication: StudyIndication;
  eligibility: Record<string, "oui" | "non">;
  physicianConfirmation: string;
  physicianConfirmedOn: Date;
  cycleAnchor: Date | null;
  cycleLengthDays: number | null;
}

export interface EligibilityResult {
  eligible: boolean;
  missing: string[];
  failed: string[];
}

export function evaluateEligibility(
  indication: StudyIndication,
  answers: Record<string, unknown>,
): EligibilityResult {
  const missing: string[] = [];
  const failed: string[] = [];
  for (const item of eligibilityItems(indication)) {
    const answer = answers[item.id];
    if (answer !== "oui" && answer !== "non") missing.push(item.id);
    else if (answer !== item.expected) failed.push(item.id);
  }
  return { eligible: missing.length === 0 && failed.length === 0, missing, failed };
}

export function parseEnrolment(form: FormData): EnrolmentInput | null {
  if (form.get("studyEnrol") !== "on") return null;
  const raw = object(readJson(form.get("enrolment"), "Inclusion dans l’étude"));
  const studyIndication = choice(
    raw.studyIndication,
    STUDY_INDICATIONS,
    "Indication de l’étude",
  ) as StudyIndication;
  const answers = object(raw.eligibility ?? {});
  const result = evaluateEligibility(studyIndication, answers);
  if (result.missing.length > 0)
    throw new RegistryValidationError(
      "Répondez à chaque critère d’éligibilité avant l’inclusion.",
    );
  if (!result.eligible)
    throw new RegistryValidationError(
      "Le patient ne remplit pas les critères d’éligibilité : inscrivez-le dans le journal de pré-inclusion comme non éligible.",
    );
  if (raw.consentAttested !== true)
    throw new RegistryValidationError(
      "Confirmez que le patient a reçu la note d’information de l’étude et accepte d’y participer.",
    );
  const physicianConfirmation = choice(
    raw.physicianConfirmation,
    PHYSICIAN_CONFIRMATIONS,
    "Confirmation médicale du diagnostic",
  )!;
  const physicianConfirmedOn = dateOnly(
    raw.physicianConfirmedOn,
    "Date de la confirmation médicale",
  );
  let cycleAnchor: Date | null = null;
  let cycleLengthDays: number | null = null;
  if (STUDY_INDICATIONS[studyIndication].diaries.includes("CYCLE")) {
    cycleAnchor = dateOnly(raw.cycleAnchor, "Date de début des dernières règles");
    cycleLengthDays = integer(raw.cycleLengthDays, "Durée habituelle du cycle", 21, 35)!;
    const ageDays = (Date.now() - cycleAnchor.getTime()) / 86400000;
    if (ageDays > 60) fail("Date de début des dernières règles (60 jours au plus)");
  }
  return {
    studyIndication,
    eligibility: Object.fromEntries(
      eligibilityItems(studyIndication).map((i) => [
        i.id,
        answers[i.id] as "oui" | "non",
      ]),
    ),
    physicianConfirmation,
    physicianConfirmedOn,
    cycleAnchor,
    cycleLengthDays,
  };
}

export interface ScreeningInput {
  screenedOn: Date;
  studyIndication: StudyIndication;
  outcome: "DECLINED" | "INELIGIBLE" | "NOT_APPROACHED";
  reasonCode: string | null;
  ageBand: string | null;
  sex: string | null;
}

// Les inclusions sont journalisées automatiquement ; ce formulaire couvre
// les patients pré-sélectionnés qui ne sont pas inclus.
export function parseScreening(form: FormData): ScreeningInput {
  const outcome = choice(
    form.get("outcome"),
    { DECLINED: 1, INELIGIBLE: 1, NOT_APPROACHED: 1 },
    "Issue de la pré-inclusion",
  ) as ScreeningInput["outcome"];
  return {
    screenedOn: dateOnly(form.get("screenedOn"), "Date de pré-inclusion"),
    studyIndication: choice(
      form.get("studyIndication"),
      STUDY_INDICATIONS,
      "Indication",
    ) as StudyIndication,
    outcome,
    reasonCode: choice(form.get("reasonCode"), SCREENING_REASONS, "Motif", outcome !== "NOT_APPROACHED"),
    ageBand: choice(
      form.get("ageBand"),
      Object.fromEntries(AGE_BANDS.map((v) => [v, v])),
      "Tranche d’âge",
      false,
    ),
    sex: choice(form.get("sex"), { F: 1, M: 1, X: 1 }, "Sexe", false),
  };
}
