import { timingSafeEqual } from "crypto";

// Accès à la route des tâches planifiées (POST /api/jobs/tick).
// Deux secrets acceptés, pour rester indépendant de l'hébergeur :
// - JOBS_SECRET, pour tout planificateur (cron système, autre hébergeur…) ;
// - CRON_SECRET, que Vercel Schedules envoie sur une cible « path ».
// Un secret de moins de 16 caractères est ignoré ; sans secret valable,
// la route reste désactivée.

export const MIN_SECRET_LENGTH = 16;

type Env = Record<string, string | undefined>;

export function jobSecrets(env: Env = process.env): string[] {
  return [env.JOBS_SECRET, env.CRON_SECRET].filter(
    (secret): secret is string => !!secret && secret.length >= MIN_SECRET_LENGTH,
  );
}

function matches(header: string, secret: string) {
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function tickAccess(header: string | null, env: Env = process.env) {
  const secrets = jobSecrets(env);
  if (secrets.length === 0) return "disabled" as const;
  return secrets.some((secret) => matches(header ?? "", secret)) ? ("ok" as const) : ("denied" as const);
}
