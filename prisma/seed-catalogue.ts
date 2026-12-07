// Charge le catalogue provisoire des territoires (statut DRAFT).
// Idempotent : un catalogue déjà présent n'est jamais modifié ; une révision
// est chargée sous un nouveau numéro de version.
import { PrismaClient } from "@prisma/client";
import {
  CATALOGUE_SOURCE,
  CATALOGUE_VERSION,
  GATEWAYS,
  TARGET_REGIONS,
  TERRITORIES,
  gradientDegree,
} from "../lib/studies/catalogue";
import type { TargetRegion } from "../lib/studies/pelvis-rop";

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.territoryCatalogVersion.findUnique({
    where: { version: CATALOGUE_VERSION },
  });
  if (existing) {
    console.log(`Catalogue ${CATALOGUE_VERSION} déjà présent (${existing.status}).`);
    return;
  }
  await prisma.territoryCatalogVersion.create({
    data: {
      version: CATALOGUE_VERSION,
      sourceNote: CATALOGUE_SOURCE,
      territories: {
        create: TERRITORIES.map((t) => ({
          code: t.code,
          site: t.site,
          label: t.label,
          gateway: t.gateway,
          segments: GATEWAYS[t.gateway].segments,
          landmarks: t.landmarks,
          targets: {
            create: (Object.keys(TARGET_REGIONS) as TargetRegion[]).map((region) => ({
              targetRegion: region,
              gradientDegree: gradientDegree(t.gateway, region),
            })),
          },
        })),
      },
    },
  });
  console.log(`Catalogue ${CATALOGUE_VERSION} chargé (brouillon) : ${TERRITORIES.length} territoires.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
