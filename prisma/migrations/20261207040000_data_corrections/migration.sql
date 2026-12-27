-- AlterTable
ALTER TABLE "Study" ADD COLUMN     "lockManifestSha" TEXT;

-- CreateTable
CREATE TABLE "DataCorrection" (
    "id" TEXT NOT NULL,
    "episodeId" TEXT NOT NULL,
    "objectType" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "kind" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DataCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DataCorrection_episodeId_idx" ON "DataCorrection"("episodeId");

-- CreateIndex
CREATE INDEX "DataCorrection_objectType_objectId_idx" ON "DataCorrection"("objectType", "objectId");

-- AddForeignKey
ALTER TABLE "DataCorrection" ADD CONSTRAINT "DataCorrection_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "Episode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataCorrection" ADD CONSTRAINT "DataCorrection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

