-- CreateEnum
CREATE TYPE "AdverseEventSeverity" AS ENUM ('MILD', 'MODERATE', 'SEVERE');

-- CreateEnum
CREATE TYPE "AdverseEventRelatedness" AS ENUM ('NOT_RELATED', 'UNLIKELY', 'POSSIBLE', 'PROBABLE', 'CERTAIN');

-- CreateEnum
CREATE TYPE "AdverseEventOutcome" AS ENUM ('RECOVERED', 'RECOVERING', 'NOT_RECOVERED', 'RECOVERED_WITH_SEQUELAE', 'FATAL', 'UNKNOWN');

-- CreateTable
CREATE TABLE "AdverseEvent" (
    "id" TEXT NOT NULL,
    "episodeId" TEXT NOT NULL,
    "sessionId" TEXT,
    "alertId" TEXT,
    "onsetDate" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "serious" BOOLEAN NOT NULL,
    "seriousCriteria" JSONB,
    "severity" "AdverseEventSeverity" NOT NULL,
    "relatedness" "AdverseEventRelatedness" NOT NULL,
    "actionTaken" TEXT NOT NULL,
    "outcome" "AdverseEventOutcome" NOT NULL,
    "resolvedOn" DATE,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "vigilanceAcknowledgedAt" TIMESTAMP(3),
    "vigilanceAcknowledgedById" TEXT,
    "sponsorNotifiedAt" TIMESTAMP(3),

    CONSTRAINT "AdverseEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdverseEvent_alertId_key" ON "AdverseEvent"("alertId");

-- CreateIndex
CREATE INDEX "AdverseEvent_episodeId_idx" ON "AdverseEvent"("episodeId");

-- CreateIndex
CREATE INDEX "AdverseEvent_serious_vigilanceAcknowledgedAt_idx" ON "AdverseEvent"("serious", "vigilanceAcknowledgedAt");

-- AddForeignKey
ALTER TABLE "AdverseEvent" ADD CONSTRAINT "AdverseEvent_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "Episode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdverseEvent" ADD CONSTRAINT "AdverseEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "TreatmentSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdverseEvent" ADD CONSTRAINT "AdverseEvent_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "Alert"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdverseEvent" ADD CONSTRAINT "AdverseEvent_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdverseEvent" ADD CONSTRAINT "AdverseEvent_vigilanceAcknowledgedById_fkey" FOREIGN KEY ("vigilanceAcknowledgedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

