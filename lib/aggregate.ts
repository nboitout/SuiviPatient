import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { reactionOver72h } from "./alerts";
import { INDICATION_LABELS } from "./labels";
import { isCounted, numberOf, outcomeOf, parseAnswers, tally, type Tally } from "./outcomes";
import type { Answers } from "./questionnaires";
import { daysSinceLastSession } from "./studies/time";

// Résultats de la communauté ROP (spécifications section 8.2) : descriptifs,
// tirés du suivi courant. Règle de taille de cellule minimale (8.3 / ADM-07) :
// toute cellule portant sur moins de MIN_CELL_SIZE épisodes est supprimée des
// vues et exports pour réduire le risque de ré-identification.
//
// Étude : un patient inclus dans une étude n'est jamais compté ici. Ses
// résultats ne se lisent que dans les résultats scientifiques, au moment prévu
// par le protocole.
//
// Consentement : seuls comptent les épisodes dont le patient a accepté
// l'usage collectif de ses réponses (AGGREGATED_RESEARCH) sans l'avoir retiré.
// La complétude suit les questionnaires envoyés : elle inclut aussi les
// patients pas encore interrogés, mais jamais ceux qui ont refusé. Le nombre
// d'alertes ouvertes sert à la vigilance et porte sur tout le réseau.

export const MIN_CELL_SIZE = 5;
// Repère collectif montré aux praticiens : assez de praticiens pour qu'aucun ne
// puisse déduire les résultats d'un confrère en retirant les siens.
export const MIN_PRACTITIONERS = 3;

const ACTIVE_RESEARCH_CONSENT = {
  type: "AGGREGATED_RESEARCH",
  granted: true,
  withdrawnAt: null,
} satisfies Prisma.ConsentRecordWhereInput;
const ROUTINE = { enrolment: { is: null } } satisfies Prisma.EpisodeWhereInput;
const CONSENTED = {
  ...ROUTINE,
  consents: { some: ACTIVE_RESEARCH_CONSENT },
} satisfies Prisma.EpisodeWhereInput;
const NOT_REFUSED = {
  ...ROUTINE,
  OR: [
    { consents: { some: ACTIVE_RESEARCH_CONSENT } },
    { consents: { none: { type: "AGGREGATED_RESEARCH" } } },
  ],
} satisfies Prisma.EpisodeWhereInput;

// Moments du suivi courant et question en 7 points qui s'y rapporte.
export const ROUTINE_MOMENTS = [
  { kind: "D2", field: "symptom_change", label: "48 h après la séance" },
  { kind: "D21", field: "global_change", label: "3 semaines après" },
] as const;
type Moment = (typeof ROUTINE_MOMENTS)[number]["kind"];

export interface MomentOutcome {
  kind: Moment;
  label: string;
  // null : moins de MIN_CELL_SIZE réponses.
  tally: Tally | null;
}

export interface NetworkMetrics {
  episodeCount: number;
  practitionerCount: number;
  contributingPractitioners: number;
  completion: { kind: string; expected: number; completed: number }[];
  outcomes: MomentOutcome[];
  d21ImprovementRate: number | null;
  meanSymptomChange: number | null;
  reactionRate: number | null;
  reactionOver72hRate: number | null;
  redFlagRate: number | null;
  openAlerts: number;
  indicationDistribution: { indication: string; count: number | null }[];
  outcomeByIndication: {
    indication: string;
    n: number | null;
    improvementRate: number | null;
    tally: Tally | null;
  }[];
}

const masked = (t: Tally) => (t.answered >= MIN_CELL_SIZE ? t : null);
const rate = <T>(rows: T[], test: (row: T) => boolean) =>
  rows.length >= MIN_CELL_SIZE ? rows.filter(test).length / rows.length : null;

export async function computeNetworkMetrics(now = new Date()): Promise<NetworkMetrics> {
  const [practitionerCount, openAlerts, tasks, episodes] = await Promise.all([
    prisma.user.count({ where: { role: "PRACTITIONER" } }),
    prisma.alert.count({ where: { status: { in: ["NEW", "ACKNOWLEDGED"] } } }),
    prisma.formTask.groupBy({ by: ["kind", "status"], where: { episode: NOT_REFUSED }, _count: true }),
    prisma.episode.findMany({
      where: CONSENTED,
      select: {
        practitionerId: true,
        mainIndication: true,
        treatmentSessions: { select: { performedAt: true } },
        formTasks: {
          where: { kind: { in: ["T0", "D2", "D21"] } },
          select: {
            kind: true,
            status: true,
            dueAt: true,
            response: { select: { answers: true, submittedAt: true } },
          },
        },
      },
    }),
  ]);

  const completion = ["T0", "D2", "D21"].map((kind) => {
    const rows = tasks.filter((t) => t.kind === kind);
    const expected = rows.reduce((s, r) => s + r._count, 0);
    const completed = rows.filter((r) => r.status === "COMPLETED").reduce((s, r) => s + r._count, 0);
    return { kind, expected, completed };
  });

  const read = episodes.map((e) => ({
    ...e,
    tasks: e.formTasks.map((t) => ({
      ...t,
      answers: t.response ? (parseAnswers(t.response.answers) as Answers) : null,
    })),
  }));
  const answersOf = (kind: string) =>
    read.flatMap((e) =>
      e.tasks.flatMap((t) =>
        t.kind === kind && t.response && t.answers
          ? [
              {
                answers: t.answers,
                daysSinceSession: daysSinceLastSession(
                  e.treatmentSessions.map((s) => s.performedAt),
                  t.response.submittedAt,
                ),
              },
            ]
          : [],
      ),
    );
  const tallyOf = (rows: typeof read, moment: (typeof ROUTINE_MOMENTS)[number]) =>
    tally(
      rows.flatMap((e) =>
        e.tasks
          .filter((t) => t.kind === moment.kind && isCounted(t, now))
          .map((t) => outcomeOf(t.answers?.[moment.field])),
      ),
    );
  const [, d21Moment] = ROUTINE_MOMENTS;
  const d21 = tallyOf(read, d21Moment);

  // Variation moyenne du symptôme principal T0 → J21
  const changes = read.flatMap((e) => {
    const intensity = (kind: string) =>
      numberOf(e.tasks.find((t) => t.kind === kind)?.answers?.symptom_intensity);
    const before = intensity("T0");
    const after = intensity("D21");
    return before === null || after === null ? [] : [before - after];
  });

  const byIndication = [...new Set(read.map((e) => e.mainIndication))].map((code) => ({
    indication: INDICATION_LABELS[code] ?? code,
    rows: read.filter((e) => e.mainIndication === code),
  }));
  byIndication.sort(
    (a, b) => b.rows.length - a.rows.length || a.indication.localeCompare(b.indication, "fr"),
  );

  return {
    episodeCount: read.length,
    practitionerCount,
    contributingPractitioners: new Set(read.map((e) => e.practitionerId)).size,
    completion,
    outcomes: ROUTINE_MOMENTS.map((m) => ({
      kind: m.kind,
      label: m.label,
      tally: masked(tallyOf(read, m)),
    })),
    d21ImprovementRate: d21.answered >= MIN_CELL_SIZE ? d21.counts.better / d21.answered : null,
    meanSymptomChange:
      changes.length >= MIN_CELL_SIZE ? changes.reduce((a, b) => a + b, 0) / changes.length : null,
    reactionRate: rate(
      answersOf("D2"),
      ({ answers: { reactions } }) =>
        Array.isArray(reactions) && reactions.some((x) => x !== "aucune"),
    ),
    reactionOver72hRate: rate(answersOf("D2"), (r) => reactionOver72h(r.answers, r.daysSinceSession)),
    redFlagRate: rate(
      answersOf("T0"),
      ({ answers: { safety_screen: flags } }) =>
        Array.isArray(flags) && flags.some((x) => x !== "aucun"),
    ),
    openAlerts,
    indicationDistribution: byIndication.map(({ indication, rows }) => ({
      indication,
      count: rows.length >= MIN_CELL_SIZE ? rows.length : null,
    })),
    outcomeByIndication: byIndication.map(({ indication, rows }) => {
      const t = masked(tallyOf(rows, d21Moment));
      return {
        indication,
        n: t?.answered ?? null,
        improvementRate: t ? t.counts.better / t.answered : null,
        tally: t,
      };
    }),
  };
}

// Repère collectif affiché à côté des résultats d'un praticien.
export async function communityReference(now = new Date()): Promise<MomentOutcome[] | null> {
  const m = await computeNetworkMetrics(now);
  return m.contributingPractitioners >= MIN_PRACTITIONERS ? m.outcomes : null;
}
