import type { Role } from "@prisma/client";

// Espace d'accueil et page de connexion de chaque rôle.
export function homePath(role: Role) {
  return role === "ADMIN" ? "/admin" : role === "DATA_MANAGER" ? "/donnees" : "/praticien";
}

export function loginPath(role: Role | undefined) {
  return role === "ADMIN" || role === "DATA_MANAGER" ? "/admin/login" : "/praticien/login";
}
