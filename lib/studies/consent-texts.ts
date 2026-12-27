import { PELVIS_ROP } from "./pelvis-rop";

// Note d'information et consentement de l'étude, affichés au patient.
// BROUILLON : le texte définitif est celui approuvé par le CPP ; toute
// modification change PELVIS_ROP.consentVersion.
export const STUDY_CONSENT = {
  version: PELVIS_ROP.consentVersion,
  title: "Étude PELVIS-ROP",
  paragraphs: [
    "Votre praticien participe à une étude observationnelle sur la réflexothérapie occipito-podale (ROP) et les troubles fonctionnels pelviens. Elle décrit l’évolution des symptômes de patients suivis en ROP, à l’aide de questionnaires validés.",
    "Participer ne change pas vos séances. Vous remplirez un questionnaire initial avant votre première séance, de courts carnets selon votre situation, un questionnaire très court quelques jours après chaque séance, puis deux bilans, 3 et 6 semaines après la première séance. Chaque questionnaire prend quelques minutes.",
    "Vos réponses sont pseudonymisées : aucun nom n’est demandé. Elles sont analysées par l’équipe de recherche sous un identifiant d’étude, distinct du code utilisé par votre praticien. Les résultats publiés sont uniquement collectifs.",
    "Votre participation est libre. Vous pouvez arrêter à tout moment en prévenant votre praticien, sans conséquence sur vos soins, et demander que vos données ne soient pas utilisées.",
    "Cette étude ne remplace pas un avis médical. Continuez vos traitements habituels et signalez tout changement à votre praticien.",
  ],
  checkbox:
    "J’accepte de participer à l’étude PELVIS-ROP et que mes réponses pseudonymisées soient analysées par l’équipe de recherche.",
  draftNotice:
    "Version provisoire du texte, en attente de l’avis du comité de protection des personnes.",
};
