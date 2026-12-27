// État de préparation de l'étude : instruments utilisables en production.
// Une étude ne peut ouvrir les inclusions en production que si chaque
// instrument de chaque indication a sa licence et son texte officiel vérifié.
import { INSTRUMENTS, usabilityProblems, type UsabilityPolicy } from "../instruments";
import { DIARY_INSTRUMENT } from "./forms";
import { STUDY_INDICATIONS } from "./pelvis-rop";

export interface InstrumentReadiness {
  code: string;
  name: string;
  licence: string;
  text: string;
  usedBy: string[];
  problems: string[];
}

export const PRODUCTION_POLICY: UsabilityPolicy = { allowPendingText: false };

export function instrumentReadiness(policy: UsabilityPolicy = PRODUCTION_POLICY): InstrumentReadiness[] {
  const usedBy = new Map<string, Set<string>>();
  for (const [indication, def] of Object.entries(STUDY_INDICATIONS)) {
    const codes = [
      ...Object.values(def.instruments).flat(),
      ...def.diaries.map((d) => DIARY_INSTRUMENT[d]),
    ];
    for (const code of codes) {
      if (!usedBy.has(code)) usedBy.set(code, new Set());
      usedBy.get(code)!.add(indication);
    }
  }
  return Object.values(INSTRUMENTS).map((def) => ({
    code: def.code,
    name: def.name,
    licence: `${def.licence.holder} (${def.licence.kind}${def.licence.obtained ? ", obtenue" : ", à obtenir"})`,
    text: def.text,
    usedBy: [...(usedBy.get(def.code) ?? [])],
    problems: usabilityProblems(def, policy),
  }));
}

// Instruments utilisés qui bloquent l'ouverture des inclusions.
export function blockingInstruments(policy: UsabilityPolicy = PRODUCTION_POLICY) {
  return instrumentReadiness(policy).filter((i) => i.usedBy.length > 0 && i.problems.length > 0);
}
