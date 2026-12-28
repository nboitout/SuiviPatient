"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const adminLinks = [
  ["/admin", "Vue d’ensemble"],
  ["/admin/praticiens", "Praticiens"],
  ["/admin/etudes", "Études"],
  ["/admin/observatoire", "Observatoire"],
  ["/admin/audit", "Journal d’audit"],
  ["/admin/compte", "Mon compte"],
];
const practitionerLinks = [
  ["/praticien", "Vue d’ensemble"],
  ["/praticien/resultats", "Mes résultats"],
  ["/praticien/patients", "Mes patients"],
  ["/praticien/nouveau", "Créer un suivi"],
  ["/praticien/alertes", "Alertes"],
  ["/praticien/etude", "Étude", "study"],
  ["/praticien/compte", "Mon compte"],
];

const dataLinks = [
  ["/donnees", "Export de l’étude"],
  ["/donnees/observatoire", "Observatoire"],
  ["/donnees/compte", "Mon compte"],
];

export type WorkspaceMode = "admin" | "practitioner" | "data";
const NAV_LABELS: Record<WorkspaceMode, string> = {
  admin: "Navigation administration",
  practitioner: "Navigation praticien",
  data: "Navigation données de recherche",
};

export default function WorkspaceNav({
  mode,
  showStudy = false,
}: {
  mode: WorkspaceMode;
  // Lien « Étude » réservé aux investigateurs déclarés.
  showStudy?: boolean;
}) {
  const pathname = usePathname();
  const links = (mode === "admin" ? adminLinks : mode === "data" ? dataLinks : practitionerLinks)
    .filter(([, , flag]) => flag !== "study" || showStudy)
    .map(([href, label], i) => [href, label, String(i + 1).padStart(2, "0")]);
  return (
    <nav className="workspace-nav" aria-label={NAV_LABELS[mode]}>
      {links.map(([href, label, number], i) => {
        const patientDetail = mode === "practitioner" && href === "/praticien/patients" && /^\/praticien\/(patient|episode)\//.test(pathname);
        const active = pathname === href || (i > 0 && pathname.startsWith(`${href}/`)) || patientDetail;
        return <Link key={href} href={href} aria-current={active ? "page" : undefined}><span aria-hidden="true">{number}</span>{label}</Link>;
      })}
    </nav>
  );
}
