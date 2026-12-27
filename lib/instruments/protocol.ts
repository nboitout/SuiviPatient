// Mesures propres au protocole : libellés rédigés par l'équipe de recherche
// (à faire valider avec le protocole), pas d'instrument sous licence.
import type { FieldDef } from "../questionnaires";
import { single } from "./helpers";
import type { InstrumentDef } from "./types";

function nrs(id: string, label: string, minLabel: string, maxLabel: string): FieldDef {
  return { id, type: "scale010", label, required: true, minLabel, maxLabel };
}
function count(id: string, label: string, max: number, unit = "jours"): FieldDef {
  return { id, type: "numeric", label, required: true, min: 0, max, unit };
}

// Mesure principale : gêne du jour, posée avant la première séance puis à
// J3-J4 après chaque séance, avec les mêmes mots.
export const MAIN_SYMPTOM: InstrumentDef = {
  code: "MAIN_SYMPTOM",
  name: "Symptôme principal",
  version: "0.1",
  scoringVersion: "valeurs-v1",
  language: "fr-FR",
  recallPeriod: "aujourd’hui",
  licence: { holder: "Protocole PELVIS-ROP", kind: "protocol", obtained: true },
  text: "protocol",
  intro: "Pensez au symptôme pour lequel vous consultez.",
  items: [
    nrs(
      "intensity",
      "Intensité de votre symptôme principal aujourd’hui",
      "Aucun symptôme",
      "Pire imaginable",
    ),
    nrs(
      "limitation",
      "Gêne dans vos activités quotidiennes aujourd’hui",
      "Aucune gêne",
      "Gêne maximale",
    ),
  ],
  score: (a) => ["intensity", "limitation"].map((id) => single(a, id)),
  mcid: [],
};

export const MENSTRUAL_PAIN: InstrumentDef = {
  code: "MENSTRUAL_PAIN",
  name: "Douleur des règles (échelle numérique)",
  version: "0.1",
  scoringVersion: "valeurs-v1",
  language: "fr-FR",
  recallPeriod: "dernières règles",
  licence: { holder: "Protocole PELVIS-ROP", kind: "protocol", obtained: true },
  text: "protocol",
  intro: "Ces questions portent sur vos dernières règles.",
  items: [
    nrs(
      "worst_pain",
      "Pendant vos dernières règles, quelle a été votre douleur la plus forte ?",
      "Aucune douleur",
      "Pire douleur imaginable",
    ),
    count("pain_days", "Combien de jours avez-vous eu une douleur d’au moins 4 sur 10 ?", 15),
    count("analgesic_days", "Combien de jours avez-vous pris un antidouleur ?", 15),
    count(
      "missed_days",
      "Combien de jours avez-vous dû renoncer à une activité (travail, études, loisirs) ?",
      15,
    ),
  ],
  score: (a) => ["worst_pain", "pain_days", "analgesic_days", "missed_days"].map((id) => single(a, id)),
  mcid: [
    {
      scale: "worst_pain",
      value: 2,
      direction: "decrease",
      source: "Seuil du protocole (à confirmer)",
      confirmed: false,
    },
  ],
};

// Panel hors cible : sert à tester la spécificité régionale (une amélioration
// limitée au pelvis est plus difficile à attribuer à un effet global).
export const OFF_TARGET: InstrumentDef = {
  code: "OFF_TARGET",
  name: "Symptômes hors région pelvienne",
  version: "0.1",
  scoringVersion: "valeurs-v1",
  language: "fr-FR",
  recallPeriod: "7 derniers jours",
  licence: { holder: "Protocole PELVIS-ROP", kind: "protocol", obtained: true },
  text: "protocol",
  intro: "Quelques questions sur d’autres régions du corps, au cours des 7 derniers jours.",
  items: [
    nrs("neck_pain", "Douleur du cou ou des épaules", "Aucune", "Pire imaginable"),
    nrs("back_pain", "Douleur du bas du dos", "Aucune", "Pire imaginable"),
    nrs(
      "upper_digestive",
      "Inconfort digestif haut (estomac, brûlures, ballonnements après les repas)",
      "Aucun",
      "Pire imaginable",
    ),
    count("headache_days", "Sur les 14 derniers jours, combien de jours avez-vous eu mal à la tête ?", 14),
  ],
  score: (a) =>
    ["neck_pain", "back_pain", "upper_digestive", "headache_days"].map((id) => single(a, id)),
  mcid: [],
};

// ---------- Carnets ----------

export const BLADDER_DIARY: InstrumentDef = {
  code: "BLADDER_DIARY",
  name: "Carnet mictionnel (une journée)",
  version: "0.1",
  scoringVersion: "valeurs-v1",
  language: "fr-FR",
  recallPeriod: "dernières 24 heures",
  licence: { holder: "Protocole PELVIS-ROP", kind: "protocol", obtained: true },
  text: "protocol",
  intro:
    "Notez vos mictions des dernières 24 heures. Le plus simple est de compter au fil de la journée, puis de répondre le soir ou le lendemain matin.",
  items: [
    count("day_voids", "Nombre de fois où vous avez uriné pendant la journée (du lever au coucher)", 40, "fois"),
    count("night_voids", "Nombre de fois où vous vous êtes levé(e) la nuit pour uriner", 15, "fois"),
    count("urgency", "Nombre de besoins urgents, difficiles à retenir", 40, "fois"),
    count("urge_leaks", "Nombre de fuites survenues avec un besoin urgent", 40, "fois"),
    count("pads", "Nombre de protections utilisées", 20, "protections"),
  ],
  score: (a) =>
    ["day_voids", "night_voids", "urgency", "urge_leaks", "pads"].map((id) => single(a, id)),
  mcid: [],
};

export const STOOL_DIARY: InstrumentDef = {
  code: "STOOL_DIARY",
  name: "Carnet des selles (une semaine)",
  version: "0.1",
  scoringVersion: "valeurs-v1",
  language: "fr-FR",
  recallPeriod: "7 derniers jours",
  licence: { holder: "Protocole PELVIS-ROP", kind: "protocol", obtained: true },
  text: "protocol",
  intro: "Ces questions portent sur les 7 derniers jours.",
  items: [
    count(
      "sbm",
      "Nombre de selles spontanées (sans laxatif ni lavement dans les 24 heures précédentes)",
      35,
      "selles",
    ),
    count(
      "csbm",
      "Parmi elles, combien avec une sensation d’évacuation complète ?",
      35,
      "selles",
    ),
    {
      id: "bristol",
      type: "single",
      label: "Type de selles le plus fréquent (échelle de Bristol)",
      help: "Reportez-vous à l’échelle de Bristol illustrée remise par votre praticien.",
      required: true,
      options: [1, 2, 3, 4, 5, 6, 7].map((v) => ({ value: String(v), label: `Type ${v}` })),
    },
    count("laxative_days", "Nombre de jours avec prise d’un laxatif ou d’un lavement", 7),
    {
      id: "straining",
      type: "single",
      label: "Efforts de poussée pour aller à la selle",
      required: true,
      options: ["Aucun", "Légers", "Modérés", "Importants", "Très importants"].map((label, v) => ({
        value: String(v),
        label,
      })),
    },
  ],
  score: (a) => ["sbm", "csbm", "bristol", "laxative_days", "straining"].map((id) => single(a, id)),
  mcid: [],
};

export const CYCLE_DIARY: InstrumentDef = {
  code: "CYCLE_DIARY",
  name: "Carnet de cycle",
  version: "0.1",
  scoringVersion: "valeurs-v1",
  language: "fr-FR",
  recallPeriod: "règles en cours ou qui viennent de se terminer",
  licence: { holder: "Protocole PELVIS-ROP", kind: "protocol", obtained: true },
  text: "protocol",
  intro:
    "Ce carnet porte sur vos règles les plus récentes. Si elles n’ont pas encore commencé, revenez plus tard avec le même lien.",
  items: [
    {
      id: "period_start",
      type: "date",
      label: "Date du premier jour de ces règles",
      required: true,
    },
    ...MENSTRUAL_PAIN.items,
  ],
  score: (a) => MENSTRUAL_PAIN.score(a),
  mcid: [],
};
