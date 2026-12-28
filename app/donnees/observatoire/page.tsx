import { computeNetworkMetrics } from "@/lib/aggregate";
import { prisma } from "@/lib/db";
import { DEMO_USERS } from "@/lib/demo";
import { requireDataManagerPage } from "@/lib/admin-access";
import RefreshButton from "@/components/RefreshButton";
import CommunityResults from "@/components/results/CommunityResults";
import ResultsTabs from "@/components/results/ResultsTabs";

// Même vue agrégée que l'administration, pour l'équipe de recherche.

export const dynamic = "force-dynamic";

export default async function CommunityPage() {
  await requireDataManagerPage();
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
      <ResultsTabs base="/donnees/observatoire" current="community" />
      <CommunityResults metrics={metrics} demo={demoUsers > 0} />
    </>
  );
}
