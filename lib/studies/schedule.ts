// Calendrier du protocole : fonctions pures, sans accès à la base.
//
// Deux étapes :
// 1. à l'inclusion (avant tout traitement) : questionnaire initial et carnets
//    de référence ;
// 2. à la première séance (jour 0) : questionnaire après séance 1, contrôle de
//    tolérance J2, fin de cure, J90, J180, carnets de suivi et cycles.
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
  | "STUDY_EOC"
  | "STUDY_D90"
  | "STUDY_D180"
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

export function eocDay(): number {
  return PELVIS_ROP.courseWeeks * 7;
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
  const eoc = eocDay();
  const tasks: TaskSpec[] = [
    windowed("STUDY_S1", day0, 0, "STUDY_S1"),
    windowed("D2", day0, 2, "D2"),
    windowed("STUDY_EOC", day0, eoc, "STUDY_EOC"),
    windowed("STUDY_D90", day0, 90, "STUDY_D90"),
    windowed("STUDY_D180", day0, 180, "STUDY_D180"),
  ];
  const eocClose = tasks[2].closesAt;
  if (def.diaries.includes("BLADDER")) {
    const days = PELVIS_ROP.bladderDiaryDays;
    for (let d = 1; d <= days; d++) {
      const openDay = eoc - days - 1 + d;
      tasks.push({
        kind: "DIARY",
        occurrence: BLADDER_BASELINE_OCCURRENCES.length + d,
        diaryType: "BLADDER",
        diaryDay: d,
        openFrom: addDays(day0, openDay),
        dueAt: addDays(day0, openDay + 1),
        closesAt: eocClose,
      });
    }
  }
  if (def.diaries.includes("STOOL")) {
    const weeks = [
      ...Array.from({ length: PELVIS_ROP.courseWeeks }, (_, i) => 7 * (i + 1)),
      91,
      181,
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

// Présentation au patient : une tâche à la fois, la plus prioritaire.
const KIND_ORDER: Record<string, number> = {
  T0: 0,
  STUDY_T0: 0,
  STUDY_S1: 1,
  D2: 2,
  DIARY: 3,
  D21: 4,
  STUDY_EOC: 4,
  STUDY_D90: 5,
  STUDY_D180: 6,
};

export interface TaskLike {
  id: string;
  kind: string;
  occurrence?: number;
  status: string;
  openFrom: Date;
  dueAt: Date;
  closesAt?: Date | null;
}

function byPriority(a: TaskLike, b: TaskLike) {
  return (
    (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) ||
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
