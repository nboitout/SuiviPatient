-- Calendrier d'étude 0.2 : point après chaque séance, bilan principal, dernier
-- bilan. Ajout seul ; les genres du calendrier 0.1 restent lisibles.
-- AlterEnum
ALTER TYPE "FormKind" ADD VALUE 'STUDY_POST';
ALTER TYPE "FormKind" ADD VALUE 'STUDY_MAIN';
ALTER TYPE "FormKind" ADD VALUE 'STUDY_FINAL';
