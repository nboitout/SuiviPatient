import { requireDataManagerPage } from "@/lib/admin-access";
import { studyResults } from "@/lib/studies/results";
import RefreshButton from "@/components/RefreshButton";
import ResultsTabs from "@/components/results/ResultsTabs";
import StudyResults from "@/components/results/StudyResults";

export const dynamic = "force-dynamic";

export default async function StudyResultsPage() {
  await requireDataManagerPage();
  const study = await studyResults();
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Observatoire</p>
          <h1>Résultats scientifiques PELVIS-ROP</h1>
        </div>
        <RefreshButton />
      </div>
      <ResultsTabs base="/donnees/observatoire" current="study" />
      {study ? (
        <StudyResults study={study} />
      ) : (
        <p className="card">L’étude n’est pas encore créée dans l’application.</p>
      )}
    </>
  );
}
