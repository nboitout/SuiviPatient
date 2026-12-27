import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdminPage as requireAdmin } from "@/lib/admin-access";
import { activateCatalogAction } from "@/app/admin/study-actions";
import {
  DEGREE_LABELS,
  GATEWAYS,
  TARGET_REGIONS,
  type Gateway,
} from "@/lib/studies/catalogue";
import type { TargetRegion } from "@/lib/studies/pelvis-rop";

// Catalogue des territoires : versions, contenu et activation. Le degré du
// gradient est affiché pour vérification ; il n'est jamais saisi en séance.

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Brouillon",
  ACTIVE: "Actif",
  RETIRED: "Retiré",
};
const REGIONS = Object.keys(TARGET_REGIONS) as TargetRegion[];

export default async function TerritoryCataloguePage() {
  await requireAdmin();
  const catalogs = await prisma.territoryCatalogVersion.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      territories: { include: { targets: true }, orderBy: { code: "asc" } },
      _count: { select: { sessions: true } },
    },
  });
  return (
    <>
      <p>
        <Link href="/admin/etudes">← Étude PELVIS-ROP</Link>
      </p>
      <h1>Catalogue des territoires</h1>
      <p className="muted" style={{ maxWidth: 720 }}>
        Chaque séance d’étude est codée avec les territoires du catalogue actif. Une
        révision (par exemple après le consensus Delphi) est chargée comme une nouvelle
        version : les séances déjà codées gardent la leur. Degrés du gradient :{" "}
        {Object.entries(DEGREE_LABELS)
          .map(([degree, label]) => `${degree} = ${label.toLowerCase()}`)
          .join(" · ")}
        .
      </p>
      {catalogs.length === 0 ? (
        <div className="card">
          <p>
            Aucun catalogue chargé. Chargez la version provisoire avec{" "}
            <code>npm run db:seed-catalogue</code>.
          </p>
        </div>
      ) : null}
      {catalogs.map((catalog) => (
        <div className="card" key={catalog.id}>
          <div className="action-row">
            <h2 style={{ margin: 0 }}>{catalog.version}</h2>
            <span
              className={`badge ${catalog.status === "ACTIVE" ? "badge-ok" : "badge-neutral"}`}
            >
              {STATUS_LABELS[catalog.status]}
            </span>
            {catalog.status === "DRAFT" ? (
              <form action={activateCatalogAction.bind(null, catalog.id)}>
                <button className="btn btn-small" type="submit">
                  Activer cette version
                </button>
              </form>
            ) : null}
          </div>
          <p className="muted">
            {catalog.sourceNote}
            {catalog.activatedAt
              ? ` · Activé le ${catalog.activatedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}`
              : ""}
            {` · ${catalog._count.sessions} séance(s) codée(s)`}
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Territoire</th>
                  <th>Porte d’entrée</th>
                  <th>Segments</th>
                  {REGIONS.map((r) => (
                    <th key={r} title={TARGET_REGIONS[r].label}>
                      {TARGET_REGIONS[r].label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {catalog.territories.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.label}</strong>
                      <br />
                      <span className="muted">
                        {t.code} · {t.landmarks}
                      </span>
                    </td>
                    <td>{GATEWAYS[t.gateway as Gateway]?.label ?? t.gateway}</td>
                    <td>{t.segments}</td>
                    {REGIONS.map((r) => (
                      <td key={r}>
                        {t.targets.find((x) => x.targetRegion === r)?.gradientDegree ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}
