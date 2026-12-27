import { prisma } from "./db";

// Limite des tentatives de connexion, d'après le journal d'audit : partagée
// entre toutes les instances du serveur. Une connexion réussie remet le
// compteur à zéro. Les adresses inconnues sont traitées de la même façon, pour
// ne pas révéler quels comptes existent.
export const MAX_FAILED_LOGINS = 10;
export const LOGIN_WINDOW_MINUTES = 15;

export async function loginBlocked(
  userId: string | null,
  address: string,
  now = new Date(),
): Promise<boolean> {
  const who = userId ? { userId } : { userId: null, detail: address };
  const windowStart = new Date(now.getTime() - LOGIN_WINDOW_MINUTES * 60_000);
  const lastSuccess = userId
    ? await prisma.auditLog.findFirst({
        where: { ...who, action: "LOGIN", outcome: "OK", createdAt: { gte: windowStart } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      })
    : null;
  const failures = await prisma.auditLog.count({
    where: {
      ...who,
      action: "LOGIN",
      outcome: { in: ["BAD_PASSWORD", "UNKNOWN_USER"] },
      createdAt: { gt: lastSuccess?.createdAt ?? windowStart },
    },
  });
  return failures >= MAX_FAILED_LOGINS;
}
