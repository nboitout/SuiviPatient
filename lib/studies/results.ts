// Résultats scientifiques de PELVIS-ROP, selon le protocole 0.3.
//
// - Aucun résultat d'efficacité n'est lisible avant le verrouillage de la base :
//   d'ici là, seuls l'avancement, la qualité et la sécurité sont calculés.
//   Exception : une étude qui ne contient que des patients fictifs.
// - Tous les patients inclus sont comptés ; un résultat manquant compte comme
//   une non-réponse.
// - Chaque indication a son propre résultat, jamais additionné aux autres.
// - Les intervalles ne tiennent pas compte du regroupement des patients par
//   praticien : l'analyse publiée revient au méthodologiste.
import { MIN_CELL_SIZE } from "../aggregate";
import { reactionOver72h } from "../alerts";
import { DEMO_SUBJECT_PREFIX } from "../demo";
import { parseAnswers } from "../outcomes";
import type { Answers } from "../questionnaires";
import { meanInterval, wilson, type Interval } from "../stats";
import { exportDecision, loadExportData, type ExportData, type ExportEnrolment } from "./export";
import {
  COURSE_END_REASONS,
  DEVIATION_LABELS,
  PELVIS_ROP,
  SCREENING_OUTCOME_LABELS,
  STUDY_INDICATIONS,
  type StudyIndication,
} from "./pelvis-rop";
import { daysSinceLastSession } from "./time";

export type ResultsAccess = "sealed" | "demo" | "final";

export function resultsAccess(
  status: string,
  enrolments: { subjectRef: string }[],
): ResultsAccess {
  if (enrolments.length > 0 && enrolments.every((e) => e.subjectRef.startsWith(DEMO_SUBJECT_PREFIX)))
    return "demo";
  return status === "LOCKED" ? "final" : "sealed";
}

export interface SubjectResult {
  responder: boolean;
  before: number | null;
  after: number | null;
  // Les deux conditions du critère sont renseignées.
  complete: boolean;
}

const responseOf = (e: ExportEnrolment, kind: string, occurrence?: number) =>
  e.episode.formTasks.find(
    (t) => t.kind === kind && (occurrence === undefined || t.occurrence === occurrence) && t.response,
  )?.response ?? null;

type StudyResponse = NonNullable<ReturnType<typeof responseOf>>;
const score = (r: StudyResponse | null, instrument: string, scale: string) =>
  r?.scores.find((s) => s.instrumentCode === instrument && s.scale === scale)?.value ?? null;

export const lastSessionOf = (e: ExportEnrolment) =>
  Math.max(0, ...e.episode.treatmentSessions.map((s) => s.sessionIndex));

// Critère principal d'un sujet, au point qui suit la séance donnée.
export function subjectResult(e: ExportEnrolment, session = lastSessionOf(e)): SubjectResult {
  const { primary } = STUDY_INDICATIONS[e.studyIndication as StudyIndication];
  const point = responseOf(e, "STUDY_POST", session);
  const baseline = responseOf(e, "STUDY_T0");
  const isDiary = primary.task === "DIARY";
  const before = isDiary
    ? score(baseline, "MENSTRUAL_PAIN", primary.scale)
    : score(baseline, primary.instrument, primary.scale);
  const after = score(isDiary ? responseOf(e, "DIARY", 1) : point, primary.instrument, primary.scale);
  const usual = point ? parseAnswers(point.answers).usual_function : undefined;
  const complete = before !== null && after !== null && typeof usual === "string";
  const responder =
    complete &&
    before > 0 &&
    // Tolérance : 10 → 7 est bien une baisse de 30 %.
    (before - after) / before >= PELVIS_ROP.responderMinReduction - 1e-9 &&
    usual === "oui";
  return { responder, before, after, complete };
}

// Toutes les séances du sujet ont leurs éléments essentiels réalisés.
export const isConforming = (e: ExportEnrolment) =>
  e.episode.treatmentSessions.length > 0 &&
  e.episode.treatmentSessions.every((s) => s.coreAdherence === 1);

export interface Proportion {
  n: number;
  // null : moins de MIN_CELL_SIZE patients.
  successes: number | null;
  interval: Interval | null;
}
function proportion(successes: number, n: number): Proportion {
  return n < MIN_CELL_SIZE
    ? { n, successes: null, interval: null }
    : { n, successes, interval: wilson(successes, n) };
}

export interface IndicationResult {
  indication: StudyIndication;
  label: string;
  measure: string;
  primary: Proportion;
  missing: number;
  // Patients avec une mesure avant et après.
  change: { n: number; interval: Interval | null };
  // null : la mesure principale ne se fait pas à J3-J4 (règles).
  firstSession: Proportion | null;
  conforming: Proportion;
}

export interface Rate {
  done: number;
  total: number;
}

export interface StudyResults {
  access: ResultsAccess;
  status: string;
  protocolVersion: string;
  targetN: number | null;
  flow: {
    screened: number;
    notEnrolled: { label: string; count: number }[];
    enrolled: number;
    excluded: number;
    ongoing: number;
    withdrawn: number;
    lost: number;
    analysed: number;
  };
  byIndication: { label: string; enrolled: number; ongoing: number }[];
  quality: { baseline: Rate; posts: Rate; diaries: Rate; sessions: Rate; subjects: Rate };
  deviations: { label: string; count: number }[];
  safety: {
    events: number;
    subjects: number;
    treated: number;
    serious: number;
    related: number;
    reactionsOver72h: number;
    posts: number;
  };
  // null tant que les résultats sont scellés.
  results: {
    indications: IndicationResult[];
    sessions: { count: number; subjects: number }[];
    courseEnds: { label: string; count: number }[];
  } | null;
}

const RELATED = ["POSSIBLE", "PROBABLE", "CERTAIN"];

export function buildStudyResults(
  data: ExportData,
): StudyResults {
  const { study } = data;
  const access = resultsAccess(study.status, data.enrolments);
  const kept = data.enrolments.filter((e) => exportDecision(e) === "export");
  // Au verrouillage, plus aucun suivi n'est « en cours » : tous sont comptés.
  const isOngoing = (e: ExportEnrolment) => study.status !== "LOCKED" && e.status === "ENROLLED";
  const analysed = kept.filter((e) => !isOngoing(e));
  const known = Object.entries(STUDY_INDICATIONS) as [
    StudyIndication,
    (typeof STUDY_INDICATIONS)[StudyIndication],
  ][];

  const tasks = kept.flatMap((e) => e.episode.formTasks);
  const completeness = (kind: string): Rate => {
    const over = tasks.filter((t) => t.kind === kind && ["COMPLETED", "EXPIRED"].includes(t.status));
    return { done: over.filter((t) => t.status === "COMPLETED").length, total: over.length };
  };
  const sessions = kept.flatMap((e) => e.episode.treatmentSessions);
  const treated = kept.filter((e) => e.episode.treatmentSessions.length > 0);
  const events = kept.flatMap((e) => e.episode.adverseEvents);
  const posts = kept.flatMap((e) =>
    e.episode.formTasks.flatMap((t) =>
      t.kind === "STUDY_POST" && t.response ? [{ e, response: t.response }] : [],
    ),
  );
  const count = <T>(rows: T[], test: (row: T) => boolean) => rows.filter(test).length;
  const notEnrolled = data.screening.filter((s) => s.outcome !== "ENROLLED");

  return {
    access,
    status: study.status,
    protocolVersion: study.protocolVersion,
    targetN: study.targetN ?? null,
    flow: {
      screened: data.enrolments.length + notEnrolled.length,
      notEnrolled: (["DECLINED", "INELIGIBLE", "NOT_APPROACHED"] as const).map((outcome) => ({
        label: SCREENING_OUTCOME_LABELS[outcome],
        count: count(notEnrolled, (s) => s.outcome === outcome),
      })),
      enrolled: data.enrolments.length,
      excluded: data.enrolments.length - kept.length,
      ongoing: count(kept, isOngoing),
      withdrawn: count(analysed, (e) => e.status === "WITHDRAWN"),
      lost: count(analysed, (e) => e.status === "LOST_TO_FOLLOW_UP"),
      analysed: analysed.length,
    },
    byIndication: known.map(([code, def]) => ({
      label: def.label,
      enrolled: count(kept, (e) => e.studyIndication === code),
      ongoing: count(kept, (e) => e.studyIndication === code && isOngoing(e)),
    })),
    quality: {
      baseline: { done: count(treated, (e) => Boolean(responseOf(e, "STUDY_T0"))), total: treated.length },
      posts: completeness("STUDY_POST"),
      diaries: completeness("DIARY"),
      sessions: { done: count(sessions, (s) => s.coreAdherence === 1), total: sessions.length },
      subjects: { done: count(treated, isConforming), total: treated.length },
    },
    deviations: Object.entries(DEVIATION_LABELS)
      .map(([code, label]) => ({
        label,
        count: count(kept.flatMap((e) => e.deviations), (d) => d.code === code),
      }))
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count),
    safety: {
      events: events.length,
      subjects: count(kept, (e) => e.episode.adverseEvents.length > 0),
      treated: treated.length,
      serious: count(events, (a) => a.serious),
      related: count(events, (a) => RELATED.includes(a.relatedness)),
      reactionsOver72h: count(posts, ({ e, response }) =>
        reactionOver72h(
          parseAnswers(response.answers) as Answers,
          daysSinceLastSession(
            e.episode.treatmentSessions.map((s) => s.performedAt),
            response.submittedAt,
          ),
        ),
      ),
      posts: posts.length,
    },
    results:
      access === "sealed"
        ? null
        : {
            indications: known.map(([code, def]) => {
              const rows = analysed.filter((e) => e.studyIndication === code);
              const main = rows.map((e) => subjectResult(e));
              const conforming = rows.filter(isConforming);
              const changes = main.flatMap((r) =>
                r.before === null || r.after === null ? [] : [r.after - r.before],
              );
              return {
                indication: code,
                label: def.label,
                measure:
                  def.primary.task === "DIARY"
                    ? "Douleur maximale, premières règles après la séance 1"
                    : "Symptôme principal, J3-J4 après la dernière séance",
                primary: proportion(count(main, (r) => r.responder), rows.length),
                missing: count(main, (r) => !r.complete),
                change: {
                  n: changes.length,
                  interval: changes.length >= MIN_CELL_SIZE ? meanInterval(changes) : null,
                },
                firstSession:
                  def.primary.task === "DIARY"
                    ? null
                    : proportion(count(rows, (e) => subjectResult(e, 1).responder), rows.length),
                conforming: proportion(
                  count(conforming, (e) => subjectResult(e).responder),
                  conforming.length,
                ),
              };
            }),
            sessions: [0, 1, 2, 3].map((n) => ({
              count: n,
              subjects: count(analysed, (e) => Math.min(3, e.episode.treatmentSessions.length) === n),
            })),
            courseEnds: [
              ...Object.entries(COURSE_END_REASONS).map(([code, label]) => ({
                label,
                count: count(analysed, (e) => e.courseEndReason === code),
              })),
              {
                label: "Aucune décision enregistrée (sortie, perdu de vue…)",
                count: count(analysed, (e) => !e.courseEndReason),
              },
            ],
          },
  };
}

export async function studyResults(): Promise<StudyResults | null> {
  const data = await loadExportData();
  return data && buildStudyResults(data);
}
