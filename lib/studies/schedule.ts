// Calendrier du protocole : fonctions pures, sans accès à la base.
//
// Deux étapes :
// 1. à l'inclusion (avant tout traitement) : questionnaire initial et carnets
//    de référence ;
// 2. à la première séance (jour 0) : questionnaire après séance 1, bilan
//    principal, dernier bilan, carnets de suivi et premières règles.
// S'y ajoute, à chaque séance, un point de décision quelques jours plus tard.
// Toutes les échéances sont des multiples de jours à partir de minuit UTC de
// la date civile de référence.

import { PELVIS_ROP, STUDY_INDICATIONS, type DiaryType, type StudyIndication } from "./pelvis-rop";
import { addDays } from "./time";

export type ScheduledKind =
  | "T0"
  | "D2"
  | "D21"
  | "STUDY_T0"
  | "STUDY_S1"
  | "STUDY_POST"
  | "STUDY_MAIN"
  | "STUDY_FINAL"
  | "DIARY";

export interface TaskSpec {
  kind: ScheduledKind;
  occurrence: number;
  diaryType: DiaryType | null;
  diaryDay: number | null;
  openFrom: Date;
  dueAt: Date;
  closesAt: Date | null;
}

// Rangs des carnets : référence d'abord, puis suivi.
export const BLADDER_BASELINE_OCCURRENCES = [1, 2, 3];
export const STOOL_BASELINE_OCCURRENCE = 1;

function windowed(
  kind: ScheduledKind,
  base: Date,
  dueDay: number,
  windowKey: string,
): TaskSpec {
  const [before, after] = PELVIS_ROP.windows[windowKey] ?? [0, 0];
  return {
    kind,
    occurrence: 1,
    diaryType: null,
    diaryDay: null,
    openFrom: addDays(base, dueDay - before),
    dueAt: addDays(base, dueDay),
    closesAt: addDays(base, dueDay + after + 1),
  };
}

// Point de décision après une séance ; son rang est celui de la séance.
export function postSessionTask(performedAt: Date, sessionIndex: number): TaskSpec {
  return {
    ...windowed("STUDY_POST", performedAt, PELVIS_ROP.postSessionDay, "STUDY_POST"),
    occurrence: sessionIndex,
  };
}

// Étape 1 : à l'inclusion. `now` est l'instant de création de l'épisode.
export function enrolmentTasks(indication: StudyIndication, now: Date): TaskSpec[] {
  const def = STUDY_INDICATIONS[indication];
  const tasks: TaskSpec[] = [
    {
      kind: "STUDY_T0",
      occurrence: 1,
      diaryType: null,
      diaryDay: null,
      openFrom: now,
      dueAt: now,
      closesAt: addDays(now, PELVIS_ROP.maxDaysToFirstSession),
    },
  ];
  if (def.diaries.includes("BLADDER")) {
    for (const day of BLADDER_BASELINE_OCCURRENCES) {
      tasks.push({
        kind: "DIARY",
        occurrence: day,
        diaryType: "BLADDER",
        diaryDay: day,
        openFrom: addDays(now, day - 1),
        dueAt: addDays(now, day),
        // Fermé à la première séance (référence avant exposition).
        closesAt: addDays(now, PELVIS_ROP.maxDaysToFirstSession),
      });
    }
  }
  if (def.diaries.includes("STOOL")) {
    tasks.push({
      kind: "DIARY",
      occurrence: STOOL_BASELINE_OCCURRENCE,
      diaryType: "STOOL",
      diaryDay: null,
      openFrom: now,
      dueAt: addDays(now, 1),
      closesAt: addDays(now, PELVIS_ROP.maxDaysToFirstSession),
    });
  }
  return tasks;
}

export function cycleStarts(
  anchor: Date,
  lengthDays: number,
  from: Date,
  count: number,
): Date[] {
  let start = anchor;
  // Premier cycle débutant à partir de la date de référence.
  while (start < from) start = addDays(start, lengthDays);
  return Array.from({ length: count }, (_, i) => addDays(start, i * lengthDays));
}

export function cycleTask(start: Date, lengthDays: number, occurrence: number): TaskSpec {
  return {
    kind: "DIARY",
    occurrence,
    diaryType: "CYCLE",
    diaryDay: null,
    // Rempli après les jours de règles, avant le cycle suivant.
    openFrom: addDays(start, 2),
    dueAt: addDays(start, 5),
    closesAt: addDays(start, lengthDays + 3),
  };
}

// Étape 2 : à la première séance. `day0` est la date civile (minuit UTC).
export function treatmentTasks(
  indication: StudyIndication,
  day0: Date,
  cycle: { anchor: Date; lengthDays: number } | null,
): TaskSpec[] {
  const def = STUDY_INDICATIONS[indication];
  const { mainDay, finalDay } = PELVIS_ROP;
  const main = windowed("STUDY_MAIN", day0, mainDay, "STUDY_MAIN");
  const final = windowed("STUDY_FINAL", day0, finalDay, "STUDY_FINAL");
  const tasks: TaskSpec[] = [windowed("STUDY_S1", day0, 0, "STUDY_S1"), main, final];
  if (def.diaries.includes("BLADDER")) {
    const days = PELVIS_ROP.bladderDiaryDays;
    // Trois jours avant chaque bilan.
    [
      { day: mainDay, closesAt: main.closesAt },
      { day: finalDay, closesAt: final.closesAt },
    ].forEach(({ day, closesAt }, i) => {
      for (let d = 1; d <= days; d++) {
        const openDay = day - days - 1 + d;
        tasks.push({
          kind: "DIARY",
          occurrence: BLADDER_BASELINE_OCCURRENCES.length + i * days + d,
          diaryType: "BLADDER",
          diaryDay: d,
          openFrom: addDays(day0, openDay),
          dueAt: addDays(day0, openDay + 1),
          closesAt,
        });
      }
    });
  }
  if (def.diaries.includes("STOOL")) {
    // Chaque semaine jusqu'au bilan principal, puis au dernier bilan.
    const weeks = [
      ...Array.from({ length: Math.floor(mainDay / 7) }, (_, i) => 7 * (i + 1)),
      finalDay,
    ];
    weeks.forEach((day, i) => {
      tasks.push({
        kind: "DIARY",
        occurrence: STOOL_BASELINE_OCCURRENCE + i + 1,
        diaryType: "STOOL",
        diaryDay: null,
        openFrom: addDays(day0, day),
        dueAt: addDays(day0, day + 1),
        closesAt: addDays(day0, day + 7),
      });
    });
  }
  if (def.diaries.includes("CYCLE") && cycle) {
    cycleStarts(cycle.anchor, cycle.lengthDays, day0, PELVIS_ROP.followedCycles).forEach(
      (start, i) => tasks.push(cycleTask(start, cycle.lengthDays, i + 1)),
    );
  }
  return tasks;
}

// Devenir du suivi d'étude : null tant qu'un recueil est encore attendu.
// Les genres du calendrier 0.1 restent lus pour les anciens suivis.
const FINAL_KINDS = ["STUDY_FINAL", "STUDY_D180"];
const OUTCOME_KINDS = ["STUDY_MAIN", "STUDY_EOC", "STUDY_D90", ...FINAL_KINDS];

export function followUpOutcome(
  tasks: { kind: string; status: string }[],
): "COMPLETED" | "LOST_TO_FOLLOW_UP" | null {
  const ended = tasks.some(
    (t) => FINAL_KINDS.includes(t.kind) && ["COMPLETED", "EXPIRED"].includes(t.status),
  );
  // Un questionnaire initial manqué reste ouvert sans date limite.
  const awaited = tasks.some(
    (t) => t.kind !== "STUDY_T0" && ["OPEN", "SCHEDULED"].includes(t.status),
  );
  if (!ended || awaited) return null;
  return tasks.some((t) => OUTCOME_KINDS.includes(t.kind) && t.status === "COMPLETED")
    ? "COMPLETED"
    : "LOST_TO_FOLLOW_UP";
}

// Présentation au patient : une tâche à la fois, la plus prioritaire. Après
// les questionnaires liés aux séances, celle dont la fenêtre se ferme en
// premier : des règles tardives ne doivent pas retenir un bilan.
const KIND_ORDER: Record<string, number> = {
  T0: 0,
  STUDY_T0: 0,
  STUDY_S1: 1,
  D2: 2,
  STUDY_POST: 2,
};
const OTHER_KINDS = 3;

export interface TaskLike {
  id: string;
  kind: string;
  occurrence?: number;
  status: string;
  openFrom: Date;
  dueAt: Date;
  closesAt?: Date | null;
}

const closing = (t: TaskLike) => t.closesAt?.getTime() ?? Number.MAX_SAFE_INTEGER;

function byPriority(a: TaskLike, b: TaskLike) {
  return (
    (KIND_ORDER[a.kind] ?? OTHER_KINDS) - (KIND_ORDER[b.kind] ?? OTHER_KINDS) ||
    closing(a) - closing(b) ||
    a.dueAt.getTime() - b.dueAt.getTime() ||
    (a.occurrence ?? 1) - (b.occurrence ?? 1)
  );
}

function pending(t: TaskLike, completedTaskIds: string[]) {
  return (
    (t.status === "OPEN" || t.status === "SCHEDULED") && !completedTaskIds.includes(t.id)
  );
}

export function currentOpenTask<T extends TaskLike>(
  tasks: T[],
  completedTaskIds: string[],
  now = new Date(),
): T | null {
  return (
    tasks
      .filter(
        (t) =>
          pending(t, completedTaskIds) &&
          t.openFrom <= now &&
          (!t.closesAt || t.closesAt > now),
      )
      .sort(byPriority)[0] ?? null
  );
}

export function nextUpcomingTask<T extends TaskLike>(
  tasks: T[],
  completedTaskIds: string[],
  now = new Date(),
): T | null {
  return (
    tasks
      .filter((t) => pending(t, completedTaskIds) && t.openFrom > now)
      .sort((a, b) => a.openFrom.getTime() - b.openFrom.getTime() || byPriority(a, b))[0] ??
    null
  );
}
