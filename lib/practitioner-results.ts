// Tableau de bord du praticien : ses patients, et eux seuls. Vue de soin,
// descriptive : le critère de l'étude scientifique n'y figure pas.
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { INDICATION_LABELS } from "./labels";
import { ROUTINE_MOMENTS } from "./aggregate";
import {
  isCounted,
  numberOf,
  outcomeOf,
  parseAnswers,
  tally,
  type Outcome,
  type Tally,
} from "./outcomes";
import { PELVIS_ROP, STUDY_INDICATION_LABELS } from "./studies/pelvis-rop";

const select = {
  id: true,
  status: true,
  mainIndication: true,
  linkExpiresAt: true,
  patient: { select: { code: true } },
  enrolment: {
    select: { status: true, studyIndication: true, courseEndedOn: true, dataRetention: true },
  },
  treatmentSessions: { select: { sessionIndex: true } },
  formTasks: {
    select: {
      kind: true,
      occurrence: true,
      status: true,
      dueAt: true,
      openFrom: true,
      closesAt: true,
      diaryType: true,
      diaryDay: true,
      response: { select: { answers: true, submittedAt: true } },
    },
  },
} satisfies Prisma.EpisodeSelect;
export type PractitionerEpisode = Prisma.EpisodeGetPayload<{ select: typeof select }>;

export interface PatientChange {
  episodeId: string;
  code: string;
  indication: string;
  study: boolean;
  before: number;
  after: number;
  // Moment de la dernière mesure.
  measured: string;
}

export interface PractitionerResults {
  // Un groupe par moment : les échéances ne se mélangent pas.
  moments: { key: string; label: string; tally: Tally }[];
  indications: { indication: string; tally: Tally }[];
  changes: PatientChange[];
  // Points J3-J4 reçus : arrêter, nouvelle séance ou reconsidérer.
  decisions: { episodeId: string; code: string; session: number; answeredAt: Date }[];
  // Questionnaires échus, encore ouverts et sans réponse.
  overdue: {
    episodeId: string;
    code: string;
    dueAt: Date;
    task: { kind: string; occurrence: number; diaryType: string | null; diaryDay: number | null };
  }[];
}

export function buildPractitionerResults(
  episodes: PractitionerEpisode[],
  now: Date,
): PractitionerResults {
  const moments = new Map<string, (Outcome | null)[]>([
    ...ROUTINE_MOMENTS.map((m) => [m.kind as string, []] as [string, (Outcome | null)[]]),
    ["STUDY_POST", []],
  ]);
  const indications = new Map<string, (Outcome | null)[]>();
  const result: PractitionerResults = {
    moments: [],
    indications: [],
    changes: [],
    decisions: [],
    overdue: [],
  };

  for (const e of episodes) {
    // Lien révoqué, ou patient opposé à l'utilisation de ses données.
    if (e.status === "REVOKED" || e.enrolment?.dataRetention === "ERASE") continue;
    const tasks = e.formTasks.map((t) => ({
      ...t,
      answers: t.response ? parseAnswers(t.response.answers) : null,
    }));
    const lastSession = Math.max(0, ...e.treatmentSessions.map((s) => s.sessionIndex));
    const code = e.patient.code;
    const indication = e.enrolment
      ? (STUDY_INDICATION_LABELS[e.enrolment.studyIndication] ?? e.enrolment.studyIndication)
      : (INDICATION_LABELS[e.mainIndication] ?? e.mainIndication);

    // Dernier moment échu du suivi : compté une fois dans son indication.
    let latest: Outcome | null | undefined;
    if (e.enrolment) {
      const point = tasks.find((t) => t.kind === "STUDY_POST" && t.occurrence === lastSession);
      if (point && isCounted(point, now)) {
        latest = outcomeOf(point.answers?.symptom_change);
        moments.get("STUDY_POST")!.push(latest);
      }
    } else {
      for (const m of ROUTINE_MOMENTS)
        for (const t of tasks.filter((t) => t.kind === m.kind && isCounted(t, now))) {
          latest = outcomeOf(t.answers?.[m.field]);
          moments.get(m.kind)!.push(latest);
        }
    }
    if (latest !== undefined)
      indications.set(indication, [...(indications.get(indication) ?? []), latest]);

    // Gêne du jour, posée dans les mêmes termes au départ et ensuite.
    const field = e.enrolment ? "MAIN_SYMPTOM.intensity" : "symptom_intensity";
    const start = tasks.find((t) => t.kind === (e.enrolment ? "STUDY_T0" : "T0"));
    const end = tasks
      .filter((t) => t.kind === (e.enrolment ? "STUDY_POST" : "D21") && t.answers)
      .sort((a, b) => b.occurrence - a.occurrence)[0];
    const before = numberOf(start?.answers?.[field]);
    const after = numberOf(end?.answers?.[field]);
    if (before !== null && after !== null)
      result.changes.push({
        episodeId: e.id,
        code,
        indication,
        study: Boolean(e.enrolment),
        before,
        after,
        measured: e.enrolment ? `J3-J4, séance ${end.occurrence}` : "3 semaines",
      });

    if (e.enrolment?.status === "ENROLLED" && !e.enrolment.courseEndedOn) {
      const point = tasks.find(
        (t) => t.kind === "STUDY_POST" && t.occurrence === lastSession && t.response,
      );
      if (point)
        result.decisions.push({
          episodeId: e.id,
          code,
          session: lastSession,
          answeredAt: point.response!.submittedAt,
        });
    }
    if (e.status === "ACTIVE" && e.linkExpiresAt > now && e.enrolment?.status !== "WITHDRAWN")
      for (const t of tasks)
        if (
          (t.status === "OPEN" || t.status === "SCHEDULED") &&
          t.dueAt < now &&
          (!t.closesAt || t.closesAt > now)
        )
          result.overdue.push({ episodeId: e.id, code, dueAt: t.dueAt, task: t });
  }

  const labels: Record<string, string> = {
    ...Object.fromEntries(ROUTINE_MOMENTS.map((m) => [m.kind, m.label])),
    STUDY_POST: `Étude ${PELVIS_ROP.code} : J3-J4 après la dernière séance`,
  };
  result.moments = [...moments]
    .map(([key, rows]) => ({ key, label: labels[key], tally: tally(rows) }))
    .filter((m) => m.tally.expected > 0);
  result.indications = [...indications]
    .map(([indication, rows]) => ({ indication, tally: tally(rows) }))
    .sort((a, b) => b.tally.expected - a.tally.expected || a.indication.localeCompare(b.indication, "fr"));
  result.changes.sort((a, b) => a.after - a.before - (b.after - b.before) || (a.code < b.code ? -1 : 1));
  result.decisions.sort((a, b) => a.answeredAt.getTime() - b.answeredAt.getTime());
  result.overdue.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  return result;
}

export async function practitionerResults(practitionerId: string, now = new Date()) {
  const episodes = await prisma.episode.findMany({ where: { practitionerId }, select });
  return buildPractitionerResults(episodes, now);
}
