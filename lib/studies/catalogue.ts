// Catalogue des territoires, version provisoire 0.1.
//
// Point de départ issu des fondements neuro-anatomiques publiés sur le site :
// portes d'entrée nerveuses du pied et de l'occiput, segments médullaires,
// régions pelviennes cibles. À réviser après le consensus Delphi (étude 0) ;
// la version révisée est chargée comme un nouveau catalogue, jamais en
// modifiant celui-ci.
//
// Degré du gradient (0–3) = min(proximité segmentaire de la porte d'entrée,
// niveau d'argument pour la région cible). Il n'est jamais saisi par le
// praticien et reste distinct des niveaux du protocole (L1–L4).

import type { TargetRegion } from "./pelvis-rop";

export const CATALOGUE_VERSION = "catalogue-0.1-brouillon";
export const CATALOGUE_SOURCE =
  "Fondements neuro-anatomiques de la ROP (site de l’institut) ; version de travail avant consensus Delphi.";

export const GATEWAYS = {
  TIBIAL_PLANTAR: { label: "Nerf tibial (plante du pied)", segments: "L4–S3", proximity: 3 },
  SURAL: { label: "Nerf sural (bord latéral du pied)", segments: "S1–S2", proximity: 2 },
  FIBULAR: { label: "Nerfs fibulaires (dos du pied)", segments: "L4–S2", proximity: 2 },
  SAPHENOUS: { label: "Nerf saphène (bord médial du pied)", segments: "L3–L4", proximity: 1 },
  OCCIPITAL: { label: "Nerfs occipitaux (occiput)", segments: "C2–C3", proximity: 1 },
} as const;
export type Gateway = keyof typeof GATEWAYS;

export const TARGET_REGIONS: Record<TargetRegion, { label: string; evidence: number }> = {
  LOWER_URINARY_TRACT: { label: "Bas appareil urinaire", evidence: 3 },
  PELVIC_FLOOR: { label: "Plancher pelvien", evidence: 3 },
  DISTAL_COLON_RECTUM: { label: "Côlon distal et rectum", evidence: 2 },
  LOWER_GENITAL_TRACT: { label: "Appareil génital bas (utérus, col)", evidence: 2 },
  PROSTATE: { label: "Prostate", evidence: 2 },
};

export const DEGREE_LABELS: Record<number, string> = {
  3: "Ciblage régional plus marqué",
  2: "Ciblage régional plausible",
  1: "Modulation fonctionnelle générale",
  0: "Correspondance point-organe non étayée",
};

export function gradientDegree(gateway: Gateway, region: TargetRegion): number {
  return Math.min(GATEWAYS[gateway].proximity, TARGET_REGIONS[region].evidence);
}

export interface TerritorySeed {
  code: string;
  site: "podal" | "occipital";
  label: string;
  gateway: Gateway;
  landmarks: string;
}

export const TERRITORIES: TerritorySeed[] = [
  {
    code: "TIB_PLANT_MED",
    site: "podal",
    label: "Plante, partie médiale",
    gateway: "TIBIAL_PLANTAR",
    landmarks: "Territoire du nerf plantaire médial : moitié médiale de la plante, de l’arche au gros orteil.",
  },
  {
    code: "TIB_PLANT_LAT",
    site: "podal",
    label: "Plante, partie latérale",
    gateway: "TIBIAL_PLANTAR",
    landmarks: "Territoire du nerf plantaire latéral : moitié latérale de la plante jusqu’au cinquième orteil.",
  },
  {
    code: "TIB_CALC",
    site: "podal",
    label: "Talon (face plantaire)",
    gateway: "TIBIAL_PLANTAR",
    landmarks: "Rameaux calcanéens médiaux : face plantaire et médiale du talon.",
  },
  {
    code: "TIB_FOREFOOT",
    site: "podal",
    label: "Avant-pied plantaire et orteils",
    gateway: "TIBIAL_PLANTAR",
    landmarks: "Nerfs digitaux plantaires : têtes métatarsiennes et pulpe des orteils.",
  },
  {
    code: "SURAL_LAT",
    site: "podal",
    label: "Bord latéral du pied",
    gateway: "SURAL",
    landmarks: "Derrière et sous la malléole latérale, le long du bord latéral jusqu’au cinquième métatarsien.",
  },
  {
    code: "FIB_DORSUM",
    site: "podal",
    label: "Dos du pied",
    gateway: "FIBULAR",
    landmarks: "Nerf fibulaire superficiel : face dorsale du pied, hors premier espace.",
  },
  {
    code: "FIB_DEEP",
    site: "podal",
    label: "Premier espace interdigital (dos)",
    gateway: "FIBULAR",
    landmarks: "Nerf fibulaire profond : face dorsale du premier espace, entre gros orteil et deuxième orteil.",
  },
  {
    code: "SAPH_MED",
    site: "podal",
    label: "Bord médial du pied et malléole médiale",
    gateway: "SAPHENOUS",
    landmarks: "Nerf saphène : devant la malléole médiale et le long du bord médial jusqu’à l’arche.",
  },
  {
    code: "OCC_GREATER",
    site: "occipital",
    label: "Occiput, région médiale",
    gateway: "OCCIPITAL",
    landmarks: "Nerf grand occipital : sous la protubérance occipitale, de part et d’autre de la ligne médiane.",
  },
  {
    code: "OCC_LESSER",
    site: "occipital",
    label: "Occiput, région rétro-auriculaire",
    gateway: "OCCIPITAL",
    landmarks: "Nerf petit occipital : en arrière du pavillon de l’oreille, le long du bord du muscle sterno-cléido-mastoïdien.",
  },
  {
    code: "OCC_THIRD",
    site: "occipital",
    label: "Région sous-occipitale médiane",
    gateway: "OCCIPITAL",
    landmarks: "Troisième nerf occipital : ligne médiane sous-occipitale, haut de la nuque.",
  },
];
