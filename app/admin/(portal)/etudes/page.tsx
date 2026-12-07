import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdminPage as requireAdmin } from "@/lib/admin-access";
import { ensureStudy } from "@/lib/studies/records";
import { instrumentReadiness } from "@/lib/studies/readiness";
import {
  ENROLMENT_STATUS_LABELS,
  PENDING_DECISIONS,
  SCREENING_OUTCOME_LABELS,
  STUDY_INDICATIONS,
  STUDY_STATUS_LABELS,
} from "@/lib/studies/pelvis-rop";
import {
  AddInvestigatorForm,
  InvestigatorToggle,
  LockStudyForm,
  StudySettingsForm,
} from "@/components/AdminStudyForms";

// Pilotage de l'étude PELVIS-ROP : statut, investigateurs, recrutement,
// décisions de protocole en attente et préparation des instruments.

export default async function AdminStudiesPage() {
  await requireAdmin();
  const study = await ensureStudy();
  const [investigators, practitioners, enrolmentCounts, screeningCounts, activeCatalog] =
    await Promise.all([
    prisma.studyInvestigator.findMany({
      where: { studyId: study.id },
      include: { practitioner: { select: { fullName: true, email: true, certificationStatus: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.user.findMany({
      where: {
        role: "PRACTITIONER",
        certificationStatus: "ACTIVE",
        studyInvestigations: { none: { studyId: study.id } },
      },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.studyEnrolment.groupBy({
      by: ["studyIndication", "status"],
      where: { studyId: study.id },
      _count: { _all: true },
    }),
    prisma.screeningLogEntry.groupBy({
      by: ["studyIndication", "outcome"],
      where: { studyId: study.id },
      _count: { _all: true },
    }),
    prisma.territoryCatalogVersion.findFirst({ where: { status: "ACTIVE" } }),
  ]);
  const enrolled = (indication: string, status: string) =>
    enrolmentCounts.find((r) => r.studyIndication === indication && r.status === status)?._count
      ._all ?? 0;
  const screened = (indication: string, outcome: string) =>
    screeningCounts.find((r) => r.studyIndication === indication && r.outcome === outcome)?._count
      ._all ?? 0;
  const readiness = instrumentReadiness();
  const today = new Date().toISOString().slice(0, 10);
  const enrolledTotal = enrolmentCounts.reduce((sum, r) => sum + r._count._all, 0);
  const activeInvestigators = investigators.filter((i) => i.active).length;

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Recherche</p>
          <h1>Étude {study.code}</h1>
          <p className="muted">
            {study.title} · Protocole {study.protocolVersion} · Statut :{" "}
            <strong>{STUDY_STATUS_LABELS[study.status]}</strong>
            {study.targetN ? ` · ${enrolledTotal}/${study.targetN} inclus` : ` · ${enrolledTotal} inclus`}
          </p>
        </div>
      </div>

      <div className="card">
        <h2>Paramètres</h2>
        {study.status === "LOCKED" ? (
          <p className="notice notice-info">
            Étude verrouillée le{" "}
            {study.lockedAt?.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} : plus
            aucune modification n’est possible. Empreinte de l’instantané :{" "}
            <code>{study.lockManifestSha ?? "en cours de calcul"}</code>
          </p>
        ) : (
          <>
            <StudySettingsForm
              status={study.status}
              targetN={study.targetN}
              registrationRef={study.registrationRef}
            />
            <LockStudyForm code={study.code} />
          </>
        )}
      </div>

      <div className="card">
        <h2>Recrutement par indication</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Indication</th>
                {Object.entries(ENROLMENT_STATUS_LABELS).map(([k, label]) => (
                  <th key={k}>{label}</th>
                ))}
                {(["DECLINED", "INELIGIBLE", "NOT_APPROACHED"] as const).map((k) => (
                  <th key={k}>{SCREENING_OUTCOME_LABELS[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(STUDY_INDICATIONS).map(([indication, def]) => (
                <tr key={indication}>
                  <td>{def.label}</td>
                  {Object.keys(ENROLMENT_STATUS_LABELS).map((status) => (
                    <td key={status}>
                      {enrolled(indication, status)}
                    </td>
                  ))}
                  {(["DECLINED", "INELIGIBLE", "NOT_APPROACHED"] as const).map((outcome) => (
                    <td key={outcome}>
                      {screened(indication, outcome)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Investigateurs ({activeInvestigators} actif{activeInvestigators > 1 ? "s" : ""})</h2>
        {investigators.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Praticien</th>
                  <th>Formation</th>
                  <th>Protocole accepté</th>
                  <th>Statut</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {investigators.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      {inv.practitioner.fullName}
                      <br />
                      <span className="muted">{inv.practitioner.email}</span>
                    </td>
                    <td>
                      {inv.trainedOn?.toLocaleDateString("fr-FR", { timeZone: "UTC" }) ?? "—"}
                    </td>
                    <td>
                      {inv.protocolVersionAccepted === study.protocolVersion ? (
                        <span className="badge badge-ok">{inv.protocolVersionAccepted}</span>
                      ) : inv.protocolVersionAccepted ? (
                        <span className="badge badge-medium">
                          {inv.protocolVersionAccepted} (à mettre à jour)
                        </span>
                      ) : (
                        <span className="badge badge-neutral">Pas encore</span>
                      )}
                    </td>
                    <td>{inv.active ? "Actif" : "Désactivé"}</td>
                    <td>
                      <InvestigatorToggle id={inv.id} active={inv.active} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Aucun investigateur déclaré.</p>
        )}
        <h3>Ajouter un investigateur</h3>
        <AddInvestigatorForm practitioners={practitioners} today={today} />
      </div>

      <div className="card">
        <h2>Catalogue des territoires</h2>
        <p>
          {activeCatalog
            ? `Version active : ${activeCatalog.version}.`
            : "Aucun catalogue actif : les séances d’étude ne peuvent pas encore être enregistrées."}{" "}
          <Link href="/admin/etudes/territoires">Voir et gérer les versions</Link>
        </p>
        <h2>Vigilance</h2>
        <p>
          <Link href="/admin/etudes/vigilance">Événements indésirables déclarés</Link>
        </p>
      </div>

      <div className="card">
        <h2>Décisions de protocole à confirmer</h2>
        <p className="muted">
          Valeurs provisoires de la configuration, à arrêter par l’équipe de recherche
          avant l’inclusion du premier patient réel. Toute modification change la
          version du protocole.
        </p>
        <div className="table-wrap">
          <table>
            <tbody>
              {PENDING_DECISIONS.map((d) => (
                <tr key={d.key}>
                  <td style={{ width: "40%" }}>{d.label}</td>
                  <td>{d.current}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>Instruments : préparation à la production</h2>
        <p className="muted">
          Un instrument validé n’est utilisable qu’avec sa licence et son texte officiel
          français transcrit puis vérifié. En production, les inclusions restent fermées
          tant qu’un instrument utilisé n’est pas prêt.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Instrument</th>
                <th>Licence</th>
                <th>Texte</th>
                <th>Utilisé pour</th>
                <th>Prêt</th>
              </tr>
            </thead>
            <tbody>
              {readiness.map((i) => (
                <tr key={i.code}>
                  <td>{i.name}</td>
                  <td>{i.licence}</td>
                  <td>
                    {i.text === "verified"
                      ? "Officiel vérifié"
                      : i.text === "protocol"
                        ? "Rédigé pour le protocole"
                        : "Provisoire"}
                  </td>
                  <td>{i.usedBy.join(", ") || "—"}</td>
                  <td>
                    {i.problems.length === 0 ? (
                      <span className="badge badge-ok">Oui</span>
                    ) : (
                      <span className="badge badge-medium" title={i.problems.join(" ; ")}>
                        {i.problems.join(" ; ")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
