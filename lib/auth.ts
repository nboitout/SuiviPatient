import "server-only";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { generateToken, hashToken } from "./tokens";
import { logAudit } from "./audit";
import { loginBlocked } from "./login-limit";
import type { Role, User } from "@prisma/client";

const SESSION_COOKIE = "sp_session";
const SESSION_HOURS = 12;

export async function login(
  email: string,
  password: string,
  allowedRoles?: Role[],
): Promise<User | "BLOCKED" | null> {
  const address = email.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email: address } });
  if (await loginBlocked(user?.id ?? null, address)) {
    await logAudit(user?.id ?? null, "LOGIN", {
      detail: user ? undefined : address,
      outcome: "TOO_MANY_ATTEMPTS",
    });
    return "BLOCKED";
  }
  if (!user) {
    await logAudit(null, "LOGIN", { detail: address, outcome: "UNKNOWN_USER" });
    return null;
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    await logAudit(user.id, "LOGIN", { outcome: "BAD_PASSWORD" });
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    await logAudit(user.id, "LOGIN", { outcome: "ROLE_DENIED" });
    return null;
  }
  const token = generateToken();
  await prisma.authSession.create({
    data: {
      tokenHash: hashToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + SESSION_HOURS * 3600 * 1000),
    },
  });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  await logAudit(user.id, "LOGIN", { outcome: "OK" });
  return user;
}

export async function logout(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.authSession.deleteMany({ where: { tokenHash: hashToken(token) } });
    cookieStore.delete(SESSION_COOKIE);
  }
}

export async function currentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return session.user;
}

// Tout utilisateur connecté (changement de mot de passe, déconnexion).
export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

export async function requirePractitioner(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  if (user.role !== "PRACTITIONER") throw new Error("FORBIDDEN");
  return user;
}

// Équipe de recherche : seule à télécharger les tables de l'étude.
export async function requireDataManager(): Promise<User> {
  const user = await currentUser();
  if (!user || user.role !== "DATA_MANAGER") throw new Error("FORBIDDEN");
  return user;
}

export async function requireAdmin(): Promise<User> {
  const user = await currentUser();
  if (!user || user.role !== "ADMIN") throw new Error("FORBIDDEN");
  return user;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}
