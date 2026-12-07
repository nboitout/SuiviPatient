// Bibliothèque d'instruments : définitions versionnées et règles de score.
//
// Règle d'intégrité : le libellé des items d'un instrument validé n'est
// jamais rédigé de mémoire. Tant que le texte officiel français n'a pas été
// transcrit depuis la version fournie par le détenteur des droits et
// vérifié (text: "verified"), les items portent un libellé provisoire et
// l'instrument est refusé en production (voir instrumentUsable).

import type { FieldDef } from "../questionnaires";

export type LicenceKind =
  | "free" // libre d'usage (vérifier les conditions de citation)
  | "registration" // enregistrement gratuit auprès du détenteur
  | "licence" // contrat de licence requis
  | "protocol"; // items propres au protocole, rédigés par l'équipe

export interface Mcid {
  scale: string;
  value: number;
  // Sens de l'amélioration.
  direction: "decrease" | "increase";
  source: string;
  confirmed: boolean;
}

export interface ScoreResult {
  scale: string;
  value: number | null;
  missingItems: number;
}

export type ItemAnswers = Record<string, unknown>;

export interface InstrumentDef {
  code: string;
  name: string;
  // Version de la définition dans l'application (items, options).
  version: string;
  // Version des règles de score ; "pending" = score calculé à l'analyse.
  scoringVersion: string;
  language: "fr-FR";
  recallPeriod: string;
  licence: { holder: string; kind: LicenceKind; obtained: boolean; note?: string };
  text: "verified" | "pending" | "protocol";
  intro: string;
  // Identifiants d'items non préfixés ; le formulaire composé les préfixe.
  items: FieldDef[];
  score(answers: ItemAnswers): ScoreResult[];
  mcid: Mcid[];
}

export interface UsabilityPolicy {
  // Hors production : autorise les libellés provisoires pour les essais.
  allowPendingText: boolean;
}

export function usabilityProblems(def: InstrumentDef, policy: UsabilityPolicy): string[] {
  const problems: string[] = [];
  if (
    (def.licence.kind === "licence" || def.licence.kind === "registration") &&
    !def.licence.obtained
  )
    problems.push(`licence ${def.licence.holder} non obtenue`);
  if (def.text === "pending" && !policy.allowPendingText)
    problems.push("texte officiel français non saisi et vérifié");
  return problems;
}

export function instrumentUsable(def: InstrumentDef, policy: UsabilityPolicy): boolean {
  if (def.text === "pending" && policy.allowPendingText) return true;
  return usabilityProblems(def, policy).length === 0;
}

export function defaultPolicy(): UsabilityPolicy {
  return {
    allowPendingText:
      process.env.NODE_ENV !== "production" &&
      process.env.STUDY_ALLOW_PENDING_TEXT === "1",
  };
}
