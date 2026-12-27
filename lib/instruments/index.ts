import { PAC_QOL, PAC_SYM } from "./bowel";
import { CEQ, EQ5D5L, PGIC, PSS10 } from "./general";
import {
  BLADDER_DIARY,
  CYCLE_DIARY,
  MAIN_SYMPTOM,
  MENSTRUAL_PAIN,
  OFF_TARGET,
  STOOL_DIARY,
} from "./protocol";
import type { InstrumentDef } from "./types";
import { ICIQ_OAB, ICIQ_UI_SF, IPSS, NIH_CPSI, OABQ_SF } from "./urinary";

export const INSTRUMENTS: Record<string, InstrumentDef> = Object.fromEntries(
  [
    MAIN_SYMPTOM,
    ICIQ_OAB,
    ICIQ_UI_SF,
    OABQ_SF,
    IPSS,
    NIH_CPSI,
    PAC_SYM,
    PAC_QOL,
    MENSTRUAL_PAIN,
    OFF_TARGET,
    PGIC,
    PSS10,
    EQ5D5L,
    CEQ,
    BLADDER_DIARY,
    STOOL_DIARY,
    CYCLE_DIARY,
  ].map((d) => [d.code, d]),
);

export function instrument(code: string): InstrumentDef {
  const def = INSTRUMENTS[code];
  if (!def) throw new Error(`Instrument inconnu : ${code}`);
  return def;
}

export * from "./types";
