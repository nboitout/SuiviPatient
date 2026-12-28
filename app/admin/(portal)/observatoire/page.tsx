import { computeNetworkMetrics } from "@/lib/aggregate";
import { prisma } from "@/lib/db";
import { DEMO_USERS } from "@/lib/demo";
import { requireAdminPage } from "@/lib/admin-access";
import RefreshButton from "@/components/RefreshButton";
import CommunityResults from "@/components/results/CommunityResults";
import ResultsTabs from "@/components/results/ResultsTabs";

// Résultats de la communauté ROP (ADM-04, 8.2) : données agrégées seulement.

export const dynamic = "force-dynamic";

export default async function CommunityPage() {
  await requireAdminPage();
  const [metrics, demoUsers] = await Promise.all([
    computeNetworkMetrics(),
    prisma.user.count({ where: DEMO_USERS }),
  ]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Observatoire</p>
          <h1>Résultats de la communauté ROP</h1>
        </div>
        <RefreshButton />
      </div>
      <ResultsTabs base="/admin/observatoire" current="community" />
      <CommunityResults metrics={metrics} demo={demoUsers > 0} />
      <div className="card">
        <h2>Export agrégé</h2>
        <p className="muted">
          Indicateurs de cette page au format CSV, avec les mêmes effectifs masqués. Chaque export
          est journalisé (PRI-06).
        </p>
        <a className="btn btn-secondary" href="/api/admin/export">
          Télécharger l’export agrégé (CSV)
        </a>
      </div>
    </>
  );
}
