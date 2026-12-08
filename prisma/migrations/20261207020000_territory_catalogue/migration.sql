-- CreateEnum
CREATE TYPE "CatalogStatus" AS ENUM ('DRAFT', 'ACTIVE', 'RETIRED');

-- AlterTable
ALTER TABLE "TreatmentSession" ADD COLUMN     "catalogVersionId" TEXT,
ADD COLUMN     "coreAdherence" DOUBLE PRECISION,
ADD COLUMN     "fidelity" JSONB,
ADD COLUMN     "fidelityVersion" TEXT;

-- AlterTable
ALTER TABLE "SessionZoneTreatment" ADD COLUMN     "forceBand" TEXT,
ADD COLUMN     "forceNewtons" DOUBLE PRECISION,
ADD COLUMN     "protocolLevel" TEXT,
ADD COLUMN     "territoryId" TEXT,
ADD COLUMN     "zoneRole" TEXT;

-- CreateTable
CREATE TABLE "TerritoryCatalogVersion" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "status" "CatalogStatus" NOT NULL DEFAULT 'DRAFT',
    "sourceNote" TEXT,
    "activatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerritoryCatalogVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Territory" (
    "id" TEXT NOT NULL,
    "catalogVersionId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "site" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "gateway" TEXT NOT NULL,
    "segments" TEXT NOT NULL,
    "landmarks" TEXT NOT NULL,

    CONSTRAINT "Territory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerritoryTarget" (
    "id" TEXT NOT NULL,
    "territoryId" TEXT NOT NULL,
    "targetRegion" TEXT NOT NULL,
    "gradientDegree" INTEGER NOT NULL,

    CONSTRAINT "TerritoryTarget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TerritoryCatalogVersion_version_key" ON "TerritoryCatalogVersion"("version");

-- CreateIndex
CREATE UNIQUE INDEX "Territory_catalogVersionId_code_key" ON "Territory"("catalogVersionId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "TerritoryTarget_territoryId_targetRegion_key" ON "TerritoryTarget"("territoryId", "targetRegion");

-- AddForeignKey
ALTER TABLE "TreatmentSession" ADD CONSTRAINT "TreatmentSession_catalogVersionId_fkey" FOREIGN KEY ("catalogVersionId") REFERENCES "TerritoryCatalogVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionZoneTreatment" ADD CONSTRAINT "SessionZoneTreatment_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "Territory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Territory" ADD CONSTRAINT "Territory_catalogVersionId_fkey" FOREIGN KEY ("catalogVersionId") REFERENCES "TerritoryCatalogVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerritoryTarget" ADD CONSTRAINT "TerritoryTarget_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "Territory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

