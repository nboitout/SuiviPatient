import type { FieldDef } from "../questionnaires";
import type { ItemAnswers, ScoreResult } from "./types";

// Options dont la valeur est le score de l'item. Libellés provisoires tant
// que le texte officiel n'est pas saisi.
export function scoredOptions(values: number[], labels?: string[]) {
  return values.map((v, i) => ({
    value: String(v),
    label: labels?.[i] ?? `Réponse ${i + 1} (libellé officiel à saisir) : score ${v}`,
  }));
}

export function pendingItem(
  name: string,
  id: string,
  position: string,
  values: number[],
  extra: Partial<FieldDef> = {},
): FieldDef {
  return {
    id,
    type: "single",
    label: `${name}, question ${position} (texte officiel à saisir)`,
    required: true,
    options: scoredOptions(values),
    ...extra,
  };
}

export function numeric(answers: ItemAnswers, id: string): number | null {
  const v = answers[id];
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

// Somme stricte : null si un item manque.
export function strictSum(answers: ItemAnswers, ids: string[], scale: string): ScoreResult {
  const values = ids.map((id) => numeric(answers, id));
  const missing = values.filter((v) => v === null).length;
  return {
    scale,
    value: missing > 0 ? null : values.reduce<number>((a, b) => a + (b ?? 0), 0),
    missingItems: missing,
  };
}

// Moyenne des items renseignés si au moins `minFraction` sont présents.
export function proratedMean(
  answers: ItemAnswers,
  ids: string[],
  scale: string,
  minFraction = 0.5,
): ScoreResult {
  const values = ids.map((id) => numeric(answers, id)).filter((v): v is number => v !== null);
  const missing = ids.length - values.length;
  const enough = values.length > 0 && values.length / ids.length >= minFraction;
  return {
    scale,
    value: enough ? values.reduce((a, b) => a + b, 0) / values.length : null,
    missingItems: missing,
  };
}

export function single(answers: ItemAnswers, id: string, scale = id): ScoreResult {
  const value = numeric(answers, id);
  return { scale, value, missingItems: value === null ? 1 : 0 };
}

export function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

export function ids(prefix: string, count: number, start = 1): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}${start + i}`);
}
