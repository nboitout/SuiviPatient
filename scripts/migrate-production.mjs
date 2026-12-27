// Applique les migrations Prisma à la fin de la construction Vercel, en
// production uniquement : les déploiements de prévisualisation ne modifient
// jamais le schéma. Partout ailleurs (local, autre hébergeur), ce script ne
// fait rien : lancer `npm run db:migrate` explicitement.
// Jamais `prisma db push` : uniquement les migrations versionnées.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const BASELINE = "20261105000000_baseline";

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

// Neon met la base en veille : lui laisser le temps de se réveiller. Son hôte
// direct est celui du pooler sans le suffixe « -pooler ».
function directUrl(value) {
  const parsed = new URL(value);
  if (parsed.hostname.endsWith(".neon.tech"))
    parsed.hostname = parsed.hostname.replace("-pooler.", ".");
  if (!parsed.searchParams.has("connect_timeout"))
    parsed.searchParams.set("connect_timeout", "30");
  return parsed.toString();
}

const databaseUrl = directUrl(url);
const cli = resolve("node_modules/prisma/build/index.js");

function prisma(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  process.stdout.write(output);
  return { status: result.status ?? 1, output };
}

let result = prisma("migrate", "deploy");

// P3005 : base créée par `db push`, sans historique de migrations. La marquer
// comme V1 seulement si son schéma est exactement celui de la V1 ; aucune donnée
// n'est modifiée par ce marquage. Sinon, s'arrêter pour un examen manuel.
if (result.status !== 0 && result.output.includes("P3005")) {
  console.log("[migrate] base sans historique : comparaison avec le schéma V1.");
  const diff = prisma(
    "migrate", "diff", "--exit-code",
    "--from-schema-datasource", "prisma/schema.prisma",
    "--to-schema-datamodel", "prisma/baseline-v1.prisma",
  );
  if (diff.status !== 0) {
    console.error("[migrate] schéma différent de la V1 : aucune modification. Voir docs/deploiement-vercel.md.");
    process.exit(1);
  }
  result = prisma("migrate", "resolve", "--applied", BASELINE);
  if (result.status === 0) result = prisma("migrate", "deploy");
}

// Un échec fait échouer la construction : le déploiement précédent reste en ligne.
process.exit(result.status);
