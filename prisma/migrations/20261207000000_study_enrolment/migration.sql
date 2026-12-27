-- CreateEnum
CREATE TYPE "StudyStatus" AS ENUM ('DRAFT', 'RECRUITING', 'LOCKED');

-- CreateEnum
CREATE TYPE "EnrolmentStatus" AS ENUM ('ENROLLED', 'WITHDRAWN', 'COMPLETED', 'LOST_TO_FOLLOW_UP');

-- CreateEnum
CREATE TYPE "ScreeningOutcome" AS ENUM ('ENROLLED', 'DECLINED', 'INELIGIBLE', 'NOT_APPROACHED');

-- AlterEnum
ALTER TYPE "ConsentType" ADD VALUE 'STUDY_PARTICIPATION';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FormKind" ADD VALUE 'STUDY_T0';
ALTER TYPE "FormKind" ADD VALUE 'STUDY_S1';
ALTER TYPE "FormKind" ADD VALUE 'STUDY_EOC';
ALTER TYPE "FormKind" ADD VALUE 'STUDY_D90';
ALTER TYPE "FormKind" ADD VALUE 'STUDY_D180';
ALTER TYPE "FormKind" ADD VALUE 'DIARY';

-- DropIndex
DROP INDEX "FormTask_episodeId_kind_key";

-- AlterTable
ALTER TABLE "TreatmentSession" ADD COLUMN     "startTime" TEXT;

-- AlterTable
ALTER TABLE "FormTask" ADD COLUMN     "closesAt" TIMESTAMP(3),
ADD COLUMN     "diaryDay" INTEGER,
ADD COLUMN     "diaryType" TEXT,
ADD COLUMN     "occurrence" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ReminderTask" ADD COLUMN     "formTaskId" TEXT;

-- CreateTable
CREATE TABLE "AccessToken" (
    "id" TEXT NOT NULL,
    "episodeId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Study" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "protocolVersion" TEXT NOT NULL,
    "status" "StudyStatus" NOT NULL DEFAULT 'DRAFT',
    "targetN" INTEGER,
    "registrationRef" TEXT,
    "lockedAt" TIMESTAMP(3),
    "lockedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Study_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudyInvestigator" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "practitionerId" TEXT NOT NULL,
    "trainedOn" DATE,
    "protocolVersionAccepted" TEXT,
    "protocolAcceptedAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudyInvestigator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudyEnrolment" (
    "id" TEXT NOT NULL,
    "episodeId" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "subjectRef" TEXT NOT NULL,
    "studyIndication" TEXT NOT NULL,
    "protocolVersion" TEXT NOT NULL,
    "eligibilityVersion" TEXT NOT NULL,
    "eligibility" JSONB NOT NULL,
    "physicianConfirmation" TEXT NOT NULL,
    "physicianConfirmedOn" DATE,
    "consentAttestedAt" TIMESTAMP(3) NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enrolledById" TEXT NOT NULL,
    "status" "EnrolmentStatus" NOT NULL DEFAULT 'ENROLLED',
    "withdrawnAt" TIMESTAMP(3),
    "withdrawalReason" TEXT,
    "dataRetention" TEXT,
    "baselineSubmittedAt" TIMESTAMP(3),
    "firstSessionOn" DATE,
    "cycleAnchor" DATE,
    "cycleLengthDays" INTEGER,

    CONSTRAINT "StudyEnrolment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScreeningLogEntry" (
    "id" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,
    "practitionerId" TEXT NOT NULL,
    "screenedOn" DATE NOT NULL,
    "studyIndication" TEXT NOT NULL,
    "outcome" "ScreeningOutcome" NOT NULL,
    "reasonCode" TEXT,
    "ageBand" TEXT,
    "sex" TEXT,
    "enrolmentId" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScreeningLogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProtocolDeviation" (
    "id" TEXT NOT NULL,
    "enrolmentId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "sessionId" TEXT,
    "detail" TEXT,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProtocolDeviation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccessToken_tokenHash_key" ON "AccessToken"("tokenHash");

-- CreateIndex
CREATE INDEX "AccessToken_episodeId_idx" ON "AccessToken"("episodeId");

-- CreateIndex
CREATE UNIQUE INDEX "Study_code_key" ON "Study"("code");

-- CreateIndex
CREATE UNIQUE INDEX "StudyInvestigator_studyId_practitionerId_key" ON "StudyInvestigator"("studyId", "practitionerId");

-- CreateIndex
CREATE UNIQUE INDEX "StudyEnrolment_episodeId_key" ON "StudyEnrolment"("episodeId");

-- CreateIndex
CREATE UNIQUE INDEX "StudyEnrolment_subjectRef_key" ON "StudyEnrolment"("subjectRef");

-- CreateIndex
CREATE INDEX "StudyEnrolment_studyId_status_idx" ON "StudyEnrolment"("studyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ScreeningLogEntry_enrolmentId_key" ON "ScreeningLogEntry"("enrolmentId");

-- CreateIndex
CREATE INDEX "ScreeningLogEntry_studyId_practitionerId_screenedOn_idx" ON "ScreeningLogEntry"("studyId", "practitionerId", "screenedOn");

-- CreateIndex
CREATE INDEX "ProtocolDeviation_enrolmentId_idx" ON "ProtocolDeviation"("enrolmentId");

-- CreateIndex
CREATE INDEX "FormTask_status_closesAt_idx" ON "FormTask"("status", "closesAt");

-- CreateIndex
CREATE UNIQUE INDEX "FormTask_episodeId_kind_occurrence_key" ON "FormTask"("episodeId", "kind", "occurrence");

-- AddForeignKey
ALTER TABLE "ReminderTask" ADD CONSTRAINT "ReminderTask_formTaskId_fkey" FOREIGN KEY ("formTaskId") REFERENCES "FormTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessToken" ADD CONSTRAINT "AccessToken_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "Episode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyInvestigator" ADD CONSTRAINT "StudyInvestigator_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "Study"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyInvestigator" ADD CONSTRAINT "StudyInvestigator_practitionerId_fkey" FOREIGN KEY ("practitionerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyEnrolment" ADD CONSTRAINT "StudyEnrolment_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "Episode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyEnrolment" ADD CONSTRAINT "StudyEnrolment_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "Study"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScreeningLogEntry" ADD CONSTRAINT "ScreeningLogEntry_studyId_fkey" FOREIGN KEY ("studyId") REFERENCES "Study"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScreeningLogEntry" ADD CONSTRAINT "ScreeningLogEntry_practitionerId_fkey" FOREIGN KEY ("practitionerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScreeningLogEntry" ADD CONSTRAINT "ScreeningLogEntry_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "StudyEnrolment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProtocolDeviation" ADD CONSTRAINT "ProtocolDeviation_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "StudyEnrolment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

