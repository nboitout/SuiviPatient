// Conversions de dates civiles en instants, en heure de Paris.
// Les dates de séance sont des dates civiles (DATE, minuit UTC) ; l'heure de
// début saisie est locale. Aucune dépendance au fuseau du serveur.

export const STUDY_TIME_ZONE = "Europe/Paris";

function offsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return Math.round((asUtc - instant.getTime()) / 60000);
}

// "2027-03-28" + "09:30" (heure de Paris) → instant UTC.
export function localDateTimeToInstant(
  date: string,
  time: string,
  timeZone = STUDY_TIME_ZONE,
): Date {
  const naive = new Date(`${date}T${time}:00.000Z`);
  const first = offsetMinutes(naive, timeZone);
  let result = new Date(naive.getTime() - first * 60000);
  const second = offsetMinutes(result, timeZone);
  if (second !== first) result = new Date(naive.getTime() - second * 60000);
  return result;
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86400000);
}

// Date civile (minuit UTC) d'un instant, en heure de Paris.
export function civilDate(instant: Date, timeZone = STUDY_TIME_ZONE): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  return new Date(`${parts}T00:00:00.000Z`);
}

export function dayDiff(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

// Jours civils (Paris) entre la dernière séance connue à cet instant et
// l'instant donné ; null sans séance. Les séances sont des dates civiles.
export function daysSinceLastSession(sessions: Date[], at: Date): number | null {
  const days = sessions.map((s) => dayDiff(s, civilDate(at))).filter((d) => d >= 0);
  return days.length > 0 ? Math.min(...days) : null;
}
