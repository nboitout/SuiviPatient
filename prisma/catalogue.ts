// Chargement du catalogue provisoire des territoires, partagé par
// seed-catalogue.ts (production : brouillon) et seed.ts (démonstration).
// Idempotent : un catalogue déjà présent n'est jamais modifié ; une révision
// est chargée sous un nouveau numéro de version.
import type { PrismaClient } from "@prisma/client";
import {
  CATALOGUE_SOURCE,
  CATALOGUE_VERSION,
  GATEWAYS,
  TARGET_REGIONS,
  TERRITORIES,
  gradientDegree,
} from "../lib/studies/catalogue";
import type { TargetRegion } from "../lib/studies/pelvis-rop";

export async function ensureCatalogue(prisma: PrismaClient) {
  const existing = await prisma.territoryCatalogVersion.findUnique({
    where: { version: CATALOGUE_VERSION },
  });
  if (existing) return { catalogue: existing, created: false };
  const catalogue = await prisma.territoryCatalogVersion.create({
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
  return { catalogue, created: true };
}
