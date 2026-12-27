// Composition des questionnaires d'étude à partir des instruments.
import { instrument, instrumentUsable, usabilityProblems, type UsabilityPolicy } from "../instruments";
import { FORM_D2, FORM_T0, FORMS, type Answers, type FieldDef, type FormDef } from "../questionnaires";
import {
  PELVIS_ROP,
  STUDY_INDICATIONS,
  type DiaryType,
  type StudyIndication,
  type StudyTimepoint,
} from "./pelvis-rop";

export class FormUnavailableError extends Error {}

export const DIARY_INSTRUMENT: Record<DiaryType, string> = {
  BLADDER: "BLADDER_DIARY",
  STOOL: "STOOL_DIARY",
  CYCLE: "CYCLE_DIARY",
};

const TIMEPOINT_TEXT: Record<StudyTimepoint, { title: string; intro: string; estimated: string }> = {
  STUDY_T0: {
    title: "Questionnaire initial de l’étude",
    intro:
      "Ce questionnaire décrit votre situation avant la première séance. Répondez seul(e), sans aide de votre praticien.",
    estimated: "≈ 15 minutes",
  },
  STUDY_S1: {
    title: "Après votre première séance",
    intro: "Quelques questions sur ce que vous pensez des séances.",
    estimated: "≈ 2 minutes",
  },
  STUDY_MAIN: {
    title: `Bilan à ${PELVIS_ROP.mainDay / 7} semaines`,
    intro: `Ce questionnaire fait le point ${PELVIS_ROP.mainDay / 7} semaines après votre première séance.`,
    estimated: "≈ 10 minutes",
  },
  STUDY_FINAL: {
    title: `Bilan à ${PELVIS_ROP.finalDay / 7} semaines`,
    intro: `Dernier bilan de l’étude, ${PELVIS_ROP.finalDay / 7} semaines après votre première séance.`,
    estimated: "≈ 15 minutes",
  },
};

export function isStudyTimepoint(kind: string): kind is StudyTimepoint {
  return Object.hasOwn(TIMEPOINT_TEXT, kind);
}

function prefixed(code: string, field: FieldDef, section: string, intro: string, first: boolean): FieldDef {
  return {
    ...field,
    id: `${code}.${field.id}`,
    showIf: field.showIf
      ? { ...field.showIf, field: `${code}.${field.showIf.field}` }
      : undefined,
    section,
    sectionIntro: first ? intro : undefined,
  };
}

function compose(
  base: Omit<FormDef, "fields" | "instruments" | "version">,
  codes: string[],
  policy: UsabilityPolicy,
  version: string,
  leading: FieldDef[] = [],
): FormDef {
  const defs = codes.map(instrument);
  const blocked = defs.filter((d) => !instrumentUsable(d, policy));
  if (blocked.length > 0)
    throw new FormUnavailableError(
      blocked.map((d) => `${d.name} : ${usabilityProblems(d, policy).join(", ")}`).join(" ; "),
    );
  const pending = defs.some((d) => d.text === "pending");
  return {
    ...base,
    version,
    instruments: defs.map((d) => ({ code: d.code, version: d.version })),
    draftNotice: pending
      ? "Version de développement : certains libellés sont provisoires en attendant le texte officiel des questionnaires."
      : undefined,
    fields: [
      ...leading,
      ...defs.flatMap((d) =>
        d.items.map((f, i) => prefixed(d.code, f, d.name, `${d.intro} (${d.recallPeriod})`, i === 0)),
      ),
    ],
  };
}

// Le contrôle des signes d'alerte du questionnaire initial de routine est
// repris tel quel : le moteur d'alertes le lit sous le même identifiant.
const SAFETY_SCREEN = FORM_T0.fields.find((f) => f.id === "safety_screen")!;

export function buildStudyForm(
  indication: StudyIndication,
  timepoint: StudyTimepoint,
  policy: UsabilityPolicy,
): FormDef {
  const def = STUDY_INDICATIONS[indication];
  return compose(
    { kind: timepoint, ...TIMEPOINT_TEXT[timepoint] },
    def.instruments[timepoint],
    policy,
    `${PELVIS_ROP.protocolVersion}/${indication}/${timepoint}`,
    timepoint === "STUDY_T0"
      ? [{ ...SAFETY_SCREEN, section: "Votre sécurité", sectionIntro: "Avant de commencer." }]
      : [],
  );
}

// Point de décision après chaque séance : questions du suivi à 48 h, et retour
// au fonctionnement habituel (livre, chapitre 2, 9.4).
export const POST_SESSION_FORM: FormDef = {
  ...FORM_D2,
  kind: "STUDY_POST",
  version: `${PELVIS_ROP.protocolVersion}/STUDY_POST`,
  title: "Quelques jours après votre séance",
  intro: "Comment allez-vous depuis votre dernière séance ? Ce questionnaire prend moins de 2 minutes.",
  estimated: "≈ 2 minutes",
  fields: FORM_D2.fields.flatMap((f): FieldDef[] =>
    f.id === "symptom_change"
      ? [
          f,
          {
            id: "usual_function",
            type: "single",
            label: "Avez-vous retrouvé votre fonctionnement habituel ?",
            required: true,
            options: [
              { value: "oui", label: "Oui" },
              { value: "en_partie", label: "En partie" },
              { value: "non", label: "Non" },
            ],
          },
        ]
      : [f],
  ),
};

export function buildDiaryForm(
  diaryType: DiaryType,
  position: { occurrence: number; diaryDay: number | null },
  policy: UsabilityPolicy,
): FormDef {
  const code = DIARY_INSTRUMENT[diaryType];
  const titles: Record<DiaryType, string> = {
    BLADDER: `Carnet mictionnel : jour ${position.diaryDay ?? 1} sur ${PELVIS_ROP.bladderDiaryDays}`,
    STOOL: "Carnet des selles de la semaine",
    CYCLE: "Carnet de cycle",
  };
  const def = instrument(code);
  return compose(
    { kind: "DIARY", title: titles[diaryType], intro: def.intro, estimated: "≈ 2 minutes" },
    [code],
    policy,
    `${PELVIS_ROP.protocolVersion}/${code}`,
  );
}

export interface TaskForForm {
  kind: string;
  occurrence: number;
  diaryType: string | null;
  diaryDay: number | null;
}

// Formulaire présenté pour une tâche : routine (T0/J2/J21) ou étude.
export function resolveTaskForm(
  task: TaskForForm,
  indication: string | null,
  policy: UsabilityPolicy,
): FormDef {
  if (FORMS[task.kind]) return FORMS[task.kind];
  if (task.kind === "STUDY_POST") return POST_SESSION_FORM;
  if (task.kind === "DIARY" && task.diaryType && Object.hasOwn(DIARY_INSTRUMENT, task.diaryType))
    return buildDiaryForm(task.diaryType as DiaryType, task, policy);
  if (isStudyTimepoint(task.kind) && indication && Object.hasOwn(STUDY_INDICATIONS, indication))
    return buildStudyForm(indication as StudyIndication, task.kind, policy);
  throw new FormUnavailableError(`Questionnaire inconnu : ${task.kind}`);
}

export interface ComputedScore {
  instrumentCode: string;
  instrumentVersion: string;
  scoringVersion: string;
  scale: string;
  value: number | null;
  missingItems: number;
}

// Scores des instruments d'un formulaire composé.
export function scoreAnswers(form: FormDef, answers: Answers): ComputedScore[] {
  return (form.instruments ?? []).flatMap(({ code }) => {
    const def = instrument(code);
    const own: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(answers))
      if (key.startsWith(`${code}.`)) own[key.slice(code.length + 1)] = value;
    return def.score(own).map((s) => ({
      instrumentCode: def.code,
      instrumentVersion: def.version,
      scoringVersion: def.scoringVersion,
      ...s,
    }));
  });
}
