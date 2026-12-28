// Lecture commune des réponses « comment allez-vous ? » en 7 points, pour les
// tableaux de bord descriptifs (praticien et communauté ROP). Fonctions pures.
// Le critère de l'étude scientifique est défini ailleurs (lib/studies/results.ts).

export const OUTCOMES = ["better", "slight", "same", "worse"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_LABELS: Record<Outcome, string> = {
  better: "Mieux ou beaucoup mieux",
  slight: "Un peu mieux",
  same: "Inchangé",
  worse: "Moins bien",
};

const BY_ANSWER: Record<string, Outcome> = {
  beaucoup_mieux: "better",
  mieux: "better",
  un_peu_mieux: "slight",
  inchange: "same",
  un_peu_pire: "worse",
  pire: "worse",
  beaucoup_pire: "worse",
};

export function outcomeOf(answer: unknown): Outcome | null {
  return typeof answer === "string" && Object.hasOwn(BY_ANSWER, answer) ? BY_ANSWER[answer] : null;
}

export interface Tally {
  counts: Record<Outcome, number>;
  answered: number;
  // Questionnaires arrivés à échéance, remplis ou non.
  expected: number;
}

// `null` : questionnaire attendu et resté sans réponse exploitable.
export function tally(results: (Outcome | null)[]): Tally {
  const counts: Record<Outcome, number> = { better: 0, slight: 0, same: 0, worse: 0 };
  for (const r of results) if (r) counts[r] += 1;
  return {
    counts,
    answered: results.filter(Boolean).length,
    expected: results.length,
  };
}

// Pourcentages entiers dont la somme fait 100 (plus forts restes).
export function shares(t: Tally): Record<Outcome, number> {
  const exact = OUTCOMES.map((k) => (t.answered ? (t.counts[k] / t.answered) * 100 : 0));
  const floor = exact.map(Math.floor);
  const missing = t.answered ? 100 - floor.reduce((a, b) => a + b, 0) : 0;
  exact
    .map((v, i) => ({ i, rest: v - floor[i] }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
    .slice(0, missing)
    .forEach(({ i }) => (floor[i] += 1));
  return Object.fromEntries(OUTCOMES.map((k, i) => [k, floor[i]])) as Record<Outcome, number>;
}

export function parseAnswers(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// Nombre d'une réponse ; null si absente (une absence n'est pas un zéro).
export function numberOf(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Questionnaire compté dans un bilan : rempli, ou échu sans réponse.
export function isCounted(task: { status: string; dueAt: Date }, now: Date): boolean {
  return task.status === "COMPLETED" || (task.status !== "CANCELLED" && task.dueAt <= now);
}
