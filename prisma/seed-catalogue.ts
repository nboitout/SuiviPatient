// Charge le catalogue provisoire des territoires (statut DRAFT). Son
// activation se fait dans l'administration de l'étude.
import { PrismaClient } from "@prisma/client";
import { CATALOGUE_VERSION, TERRITORIES } from "../lib/studies/catalogue";
import { ensureCatalogue } from "./catalogue";

const prisma = new PrismaClient();

async function main() {
  const { catalogue, created } = await ensureCatalogue(prisma);
  console.log(
    created
      ? `Catalogue ${CATALOGUE_VERSION} chargé (brouillon) : ${TERRITORIES.length} territoires.`
      : `Catalogue ${CATALOGUE_VERSION} déjà présent (${catalogue.status}).`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
