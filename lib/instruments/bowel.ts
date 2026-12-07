// Instruments de la constipation (PAC-SYM, PAC-QOL).
import { pendingItem, proratedMean, range, ids } from "./helpers";
import type { InstrumentDef } from "./types";

const SYM = ids("q", 12);

export const PAC_SYM: InstrumentDef = {
  code: "PAC_SYM",
  name: "PAC-SYM",
  version: "1.0-app1",
  scoringVersion: "moyenne-sous-scores-v1",
  language: "fr-FR",
  recallPeriod: "2 dernières semaines",
  licence: { holder: "ePROVIDE (Mapi Research Trust)", kind: "licence", obtained: false },
  text: "pending",
  intro: "Questions sur vos symptômes de constipation au cours des 2 dernières semaines.",
  items: SYM.map((id, i) => pendingItem("PAC-SYM", id, `${i + 1}`, range(0, 4))),
  // Moyenne des items (0–4) ; sous-scores abdominal (1–4), rectal (5–7),
  // selles (8–12). Au moins la moitié des items requise.
  score: (a) => [
    proratedMean(a, SYM, "total"),
    proratedMean(a, SYM.slice(0, 4), "abdominal"),
    proratedMean(a, SYM.slice(4, 7), "rectal"),
    proratedMean(a, SYM.slice(7), "stool"),
  ],
  mcid: [],
};

export const PAC_QOL: InstrumentDef = {
  code: "PAC_QOL",
  name: "PAC-QOL",
  version: "1.0-app1",
  // Items inversés et sous-scores à reprendre du manuel d'utilisation :
  // le score est calculé à l'analyse à partir des réponses brutes.
  scoringVersion: "pending",
  language: "fr-FR",
  recallPeriod: "2 dernières semaines",
  licence: { holder: "ePROVIDE (Mapi Research Trust)", kind: "licence", obtained: false },
  text: "pending",
  intro: "Questions sur les répercussions de la constipation sur votre vie quotidienne.",
  items: ids("q", 28).map((id, i) => pendingItem("PAC-QOL", id, `${i + 1}`, range(0, 4))),
  score: () => [],
  mcid: [],
};
