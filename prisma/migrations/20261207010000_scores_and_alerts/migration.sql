-- AlterEnum
ALTER TYPE "AlertType" ADD VALUE 'INCOMPLETE_STUDY_TIMEPOINT';

-- CreateTable
CREATE TABLE "InstrumentScore" (
    "id" TEXT NOT NULL,
    "responseId" TEXT NOT NULL,
    "instrumentCode" TEXT NOT NULL,
    "instrumentVersion" TEXT NOT NULL,
    "scoringVersion" TEXT NOT NULL,
    "scale" TEXT NOT NULL,
    "value" DOUBLE PRECISION,
    "missingItems" INTEGER NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstrumentScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InstrumentScore_instrumentCode_scale_idx" ON "InstrumentScore"("instrumentCode", "scale");

-- CreateIndex
CREATE UNIQUE INDEX "InstrumentScore_responseId_instrumentCode_scale_key" ON "InstrumentScore"("responseId", "instrumentCode", "scale");

-- AddForeignKey
ALTER TABLE "InstrumentScore" ADD CONSTRAINT "InstrumentScore_responseId_fkey" FOREIGN KEY ("responseId") REFERENCES "QuestionnaireResponse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

