// Instruments urinaires. Structure (nombre d'items, valeurs de score,
// règles de calcul) codée d'après les manuels ; libellés officiels à saisir.
import type { FieldDef } from "../questionnaires";
import { pendingItem, proratedMean, range, single, strictSum, ids } from "./helpers";
import type { InstrumentDef, ScoreResult } from "./types";

function bother(name: string, id: string, position: string): FieldDef {
  return {
    id,
    type: "scale010",
    label: `${name}, question ${position} : gêne (texte officiel à saisir)`,
    required: true,
    minLabel: "libellé officiel",
    maxLabel: "libellé officiel",
  };
}

export const ICIQ_OAB: InstrumentDef = {
  code: "ICIQ_OAB",
  name: "ICIQ-OAB",
  version: "1.0-app1",
  scoringVersion: "somme-3a-6a-v1",
  language: "fr-FR",
  recallPeriod: "4 dernières semaines",
  licence: { holder: "ICIQ (Bristol Urological Institute)", kind: "registration", obtained: false },
  text: "pending",
  intro: "Questions sur vos symptômes urinaires au cours des 4 dernières semaines.",
  items: [
    pendingItem("ICIQ-OAB", "q3a", "3a", range(0, 4)),
    bother("ICIQ-OAB", "q3b", "3b"),
    pendingItem("ICIQ-OAB", "q4a", "4a", range(0, 4)),
    bother("ICIQ-OAB", "q4b", "4b"),
    pendingItem("ICIQ-OAB", "q5a", "5a", range(0, 4)),
    bother("ICIQ-OAB", "q5b", "5b"),
    pendingItem("ICIQ-OAB", "q6a", "6a", range(0, 4)),
    bother("ICIQ-OAB", "q6b", "6b"),
  ],
  // Score de symptômes : somme des items 3a à 6a (0–16). Items « b » non scorés.
  score: (a) => [strictSum(a, ["q3a", "q4a", "q5a", "q6a"], "total")],
  mcid: [],
};

export const ICIQ_UI_SF: InstrumentDef = {
  code: "ICIQ_UI_SF",
  name: "ICIQ-UI SF",
  version: "1.0-app1",
  scoringVersion: "somme-3-4-5-v1",
  language: "fr-FR",
  recallPeriod: "4 dernières semaines",
  licence: { holder: "ICIQ (Bristol Urological Institute)", kind: "registration", obtained: false },
  text: "pending",
  intro: "Questions sur les fuites urinaires au cours des 4 dernières semaines.",
  items: [
    pendingItem("ICIQ-UI SF", "q3", "3", range(0, 5)),
    pendingItem("ICIQ-UI SF", "q4", "4", [0, 2, 4, 6]),
    {
      id: "q5",
      type: "scale010",
      label: "ICIQ-UI SF, question 5 (texte officiel à saisir)",
      required: true,
      minLabel: "libellé officiel",
      maxLabel: "libellé officiel",
    },
    {
      id: "q6",
      type: "multi",
      label: "ICIQ-UI SF, question 6 : circonstances des fuites (non scorée, texte officiel à saisir)",
      required: true,
      options: "abcdefgh".split("").map((v) => ({
        value: v,
        label: `Circonstance ${v} (libellé officiel à saisir)`,
      })),
    },
  ],
  // Score 0–21 : somme des questions 3, 4 et 5 ; la question 6 n'est pas scorée.
  score: (a) => [strictSum(a, ["q3", "q4", "q5"], "total")],
  mcid: [
    {
      scale: "total",
      value: 2.5,
      direction: "decrease",
      source: "Nyström et al. 2015 (à vérifier)",
      confirmed: false,
    },
  ],
};

const OABQ_BOTHER = ids("b", 6);
const OABQ_HRQL = ids("h", 13);

// Transformation 0–100 à partir de la moyenne des items (1–6), items
// manquants remplacés par la moyenne si au moins la moitié est renseignée.
function oabq(a: Record<string, unknown>): ScoreResult[] {
  const b = proratedMean(a, OABQ_BOTHER, "symptom_bother");
  const h = proratedMean(a, OABQ_HRQL, "hrql_total");
  return [
    { ...b, value: b.value === null ? null : ((b.value - 1) / 5) * 100 },
    { ...h, value: h.value === null ? null : 100 - ((h.value - 1) / 5) * 100 },
  ];
}

export const OABQ_SF: InstrumentDef = {
  code: "OABQ_SF",
  name: "OAB-q SF",
  version: "1.0-app1",
  scoringVersion: "transforme-0-100-v1",
  language: "fr-FR",
  recallPeriod: "4 dernières semaines",
  licence: { holder: "ePROVIDE (Mapi Research Trust)", kind: "licence", obtained: false },
  text: "pending",
  intro: "Questions sur la gêne liée à vos symptômes urinaires et leurs répercussions.",
  items: [
    ...OABQ_BOTHER.map((id, i) => pendingItem("OAB-q SF", id, `gêne ${i + 1}`, range(1, 6))),
    ...OABQ_HRQL.map((id, i) =>
      pendingItem("OAB-q SF", id, `qualité de vie ${i + 1}`, range(1, 6)),
    ),
  ],
  score: oabq,
  mcid: [
    {
      scale: "symptom_bother",
      value: 10,
      direction: "decrease",
      source: "Coyne et al. 2006 (à vérifier)",
      confirmed: false,
    },
  ],
};

export const IPSS: InstrumentDef = {
  code: "IPSS",
  name: "IPSS (score international des symptômes prostatiques)",
  version: "1.0-app1",
  scoringVersion: "somme-1-7-v1",
  language: "fr-FR",
  recallPeriod: "dernier mois",
  licence: { holder: "Domaine public (AUA Symptom Index)", kind: "free", obtained: true },
  text: "pending",
  intro: "Questions sur vos symptômes urinaires au cours du dernier mois.",
  items: [
    ...ids("q", 7).map((id, i) => pendingItem("IPSS", id, `${i + 1}`, range(0, 5))),
    pendingItem("IPSS", "qol", "qualité de vie", range(0, 6)),
  ],
  // Score total 0–35 (items 1 à 7) ; qualité de vie 0–6 rapportée à part.
  score: (a) => [strictSum(a, ids("q", 7), "total"), single(a, "qol")],
  mcid: [
    {
      scale: "total",
      value: 3,
      direction: "decrease",
      source: "Barry et al. 1995 (à vérifier)",
      confirmed: false,
    },
  ],
};

const YES_NO = [
  { value: "1", label: "Oui" },
  { value: "0", label: "Non" },
];
const CPSI_PAIN = ["q1a", "q1b", "q1c", "q1d", "q2a", "q2b", "q3", "q4"];
const CPSI_URINARY = ["q5", "q6"];
const CPSI_QOL = ["q7", "q8", "q9"];

export const NIH_CPSI: InstrumentDef = {
  code: "NIH_CPSI",
  name: "NIH-CPSI (index de symptômes de prostatite chronique)",
  version: "1.0-app1",
  scoringVersion: "douleur-urinaire-qdv-v1",
  language: "fr-FR",
  recallPeriod: "dernière semaine",
  licence: {
    holder: "NIH-CPSI (Litwin et al.)",
    kind: "free",
    obtained: true,
    note: "Vérifier les conditions d’utilisation de la version française.",
  },
  text: "pending",
  intro: "Questions sur la douleur et les symptômes urinaires au cours de la dernière semaine.",
  items: [
    ...["q1a", "q1b", "q1c", "q1d", "q2a", "q2b"].map((id) => ({
      ...pendingItem("NIH-CPSI", id, id.slice(1), [1, 0]),
      options: YES_NO,
    })),
    pendingItem("NIH-CPSI", "q3", "3", range(0, 5)),
    {
      id: "q4",
      type: "scale010",
      label: "NIH-CPSI, question 4 (texte officiel à saisir)",
      required: true,
      minLabel: "libellé officiel",
      maxLabel: "libellé officiel",
    },
    pendingItem("NIH-CPSI", "q5", "5", range(0, 5)),
    pendingItem("NIH-CPSI", "q6", "6", range(0, 5)),
    pendingItem("NIH-CPSI", "q7", "7", range(0, 3)),
    pendingItem("NIH-CPSI", "q8", "8", range(0, 3)),
    pendingItem("NIH-CPSI", "q9", "9", range(0, 6)),
  ],
  // Douleur 0–21, urinaire 0–10, qualité de vie 0–12, total 0–43.
  score: (a) => {
    const pain = strictSum(a, CPSI_PAIN, "pain");
    const urinary = strictSum(a, CPSI_URINARY, "urinary");
    const qol = strictSum(a, CPSI_QOL, "qol");
    const total = strictSum(a, [...CPSI_PAIN, ...CPSI_URINARY, ...CPSI_QOL], "total");
    return [pain, urinary, qol, total];
  },
  mcid: [
    {
      scale: "total",
      value: 6,
      direction: "decrease",
      source: "Propert et al. 2006 (à vérifier)",
      confirmed: false,
    },
  ],
};
