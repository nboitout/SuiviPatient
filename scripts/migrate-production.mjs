// Applique les migrations Prisma à la fin de la construction Vercel, en
// production uniquement : les déploiements de prévisualisation ne modifient
// jamais le schéma. Partout ailleurs (local, autre hébergeur), ce script ne
// fait rien : lancer `npm run db:migrate` explicitement.
// Jamais `prisma db push` : uniquement les migrations versionnées.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

if (process.env.VERCEL_ENV !== "production") {
  console.log(`[migrate] ignoré hors production Vercel (VERCEL_ENV=${process.env.VERCEL_ENV || "absent"}).`);
  process.exit(0);
}

// Prisma Migrate a besoin d'une connexion directe : un pooler en mode
// transaction ne convient pas. Les intégrations Vercel en fournissent une.
const url =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] DATABASE_URL manquante : migrations non appliquées.");
  process.exit(1);
}

const cli = resolve("node_modules/prisma/build/index.js");
const result = spawnSync(process.execPath, [cli, "migrate", "deploy"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url },
});
// Un échec fait échouer la construction : le déploiement précédent reste en ligne.
process.exit(result.status ?? 1);
