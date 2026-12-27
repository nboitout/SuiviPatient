-- Fenêtre du livre : point J3-J4 après chaque séance, puis décision de fin de
-- cure. Ajout seul ; les genres du calendrier 0.1 restent lisibles.
-- AlterEnum
ALTER TYPE "FormKind" ADD VALUE 'STUDY_POST';

-- AlterTable
ALTER TABLE "StudyEnrolment" ADD COLUMN     "courseEndReason" TEXT,
ADD COLUMN     "courseEndedOn" DATE;
