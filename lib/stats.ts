// Statistiques descriptives des résultats de l'étude. Fonctions pures.

export interface Interval {
  value: number;
  low: number;
  high: number;
}

// Proportion et intervalle de confiance à 95 % de Wilson.
export function wilson(successes: number, n: number): Interval | null {
  if (n <= 0) return null;
  const z = 1.959964;
  const p = successes / n;
  const d = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { value: p, low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

// Quantile 97,5 % de Student pour 1 à 30 degrés de liberté.
const T975 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145,
  2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048,
  2.045, 2.042,
];
// Au-delà de 30 : développement de Cornish-Fisher au premier ordre.
const t975 = (df: number) => T975[df - 1] ?? 1.959964 + 2.372 / df;

// Moyenne et intervalle de confiance à 95 % (loi de Student).
export function meanInterval(values: number[]): Interval | null {
  const n = values.length;
  if (n < 2) return null;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  const half = t975(n - 1) * Math.sqrt(variance / n);
  return { value: mean, low: mean - half, high: mean + half };
}
