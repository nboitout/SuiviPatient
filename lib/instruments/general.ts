// Instruments communes à toutes les indications.
import type { FieldDef } from "../questionnaires";
import { numeric, pendingItem, range, single, strictSum, ids } from "./helpers";
import type { InstrumentDef } from "./types";

export const PGIC: InstrumentDef = {
  code: "PGIC",
  name: "PGIC (impression globale de changement)",
  version: "1.0-app1",
  scoringVersion: "valeur-1-7-v1",
  language: "fr-FR",
  recallPeriod: "depuis le début des séances",
  licence: { holder: "Domaine public", kind: "free", obtained: true },
  text: "pending",
  intro: "Votre impression globale depuis le début des séances.",
  // 1 = très nettement amélioré … 7 = très nettement aggravé (à saisir).
  items: [pendingItem("PGIC", "q1", "1", range(1, 7))],
  score: (a) => [single(a, "q1", "value")],
  mcid: [],
};

const PSS = ids("q", 10);
const PSS_REVERSED = ["q4", "q5", "q7", "q8"];

export const PSS10: InstrumentDef = {
  code: "PSS10",
  name: "PSS-10 (échelle de stress perçu)",
  version: "1.0-app1",
  scoringVersion: "somme-inversion-4-5-7-8-v1",
  language: "fr-FR",
  recallPeriod: "dernier mois",
  licence: {
    holder: "Cohen et al. (usage non commercial libre)",
    kind: "free",
    obtained: true,
  },
  text: "pending",
  intro: "Questions sur vos sentiments et pensées au cours du dernier mois.",
  items: PSS.map((id, i) => pendingItem("PSS-10", id, `${i + 1}`, range(0, 4))),
  // Total 0–40 ; items 4, 5, 7, 8 inversés (4 − réponse).
  score: (a) => {
    const adjusted: Record<string, unknown> = {};
    for (const id of PSS) {
      const v = numeric(a, id);
      adjusted[id] = v === null ? null : PSS_REVERSED.includes(id) ? 4 - v : v;
    }
    return [strictSum(adjusted, PSS, "total")];
  },
  mcid: [],
};

const EQ_DIMENSIONS = ["mo", "sc", "ua", "pd", "ad"];

export const EQ5D5L: InstrumentDef = {
  code: "EQ5D5L",
  name: "EQ-5D-5L",
  version: "1.0-app1",
  // Profil et EVA ; l'index se calcule à l'analyse avec la table de valeurs
  // française en vigueur.
  scoringVersion: "profil-eva-v1",
  language: "fr-FR",
  recallPeriod: "aujourd’hui",
  licence: { holder: "EuroQol Research Foundation", kind: "registration", obtained: false },
  text: "pending",
  intro: "Votre état de santé aujourd’hui.",
  items: [
    ...EQ_DIMENSIONS.map((id, i) => pendingItem("EQ-5D-5L", id, `dimension ${i + 1}`, range(1, 5))),
    {
      id: "vas",
      type: "numeric",
      label: "EQ-5D-5L, échelle visuelle analogique (texte officiel à saisir)",
      required: true,
      min: 0,
      max: 100,
    } satisfies FieldDef,
  ],
  score: (a) => {
    const levels = EQ_DIMENSIONS.map((id) => numeric(a, id));
    const missing = levels.filter((v) => v === null).length;
    return [
      {
        scale: "profile",
        value: missing ? null : Number(levels.join("")),
        missingItems: missing,
      },
      single(a, "vas"),
    ];
  },
  mcid: [],
};

const CEQ_PERCENT = range(0, 10).map((v) => v * 10);

export const CEQ: InstrumentDef = {
  code: "CEQ",
  name: "CEQ (crédibilité et attentes)",
  version: "1.0-app1",
  // Crédibilité : somme des items 1–3. Attentes : items 4–6 conservés bruts,
  // standardisés à l'analyse (échelles différentes).
  scoringVersion: "credibilite-somme-v1",
  language: "fr-FR",
  recallPeriod: "maintenant",
  licence: { holder: "Devilly & Borkovec (libre pour la recherche)", kind: "free", obtained: true },
  text: "pending",
  intro: "Ce que vous pensez des séances, après la première.",
  items: [
    pendingItem("CEQ", "c1", "1", range(1, 9)),
    pendingItem("CEQ", "c2", "2", range(1, 9)),
    pendingItem("CEQ", "c3", "3", range(1, 9)),
    pendingItem("CEQ", "e1", "4", CEQ_PERCENT),
    pendingItem("CEQ", "e2", "5", range(1, 9)),
    pendingItem("CEQ", "e3", "6", CEQ_PERCENT),
  ],
  score: (a) => [strictSum(a, ["c1", "c2", "c3"], "credibility")],
  mcid: [],
};
