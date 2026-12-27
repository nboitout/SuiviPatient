// Création d'un compte gestionnaire de données (export de recherche).
// Usage : npm run create-data-manager -- donnees@institut.fr "Nom Complet" "MotDePasseFort"

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const [email, fullName, password] = process.argv.slice(2);
  if (!email || !fullName || !password) {
    console.error('Usage : npm run create-data-manager -- email "Nom Complet" "MotDePasse"');
    process.exit(1);
  }
  if (password.length < 12) {
    console.error("Le mot de passe doit comporter au moins 12 caractères.");
    process.exit(1);
  }
  const normalized = email.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email: normalized } });
  if (existing && existing.role !== "DATA_MANAGER") {
    console.error(`Le compte ${normalized} existe déjà avec un autre rôle (${existing.role}).`);
    process.exit(1);
  }
  const user = await prisma.user.upsert({
    where: { email: normalized },
    update: {},
    create: {
      email: normalized,
      fullName,
      passwordHash: await bcrypt.hash(password, 12),
      role: "DATA_MANAGER",
      certificationStatus: "ACTIVE",
    },
  });
  console.log(`Compte gestionnaire de données prêt : ${user.email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
