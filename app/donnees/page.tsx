import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { PELVIS_ROP, STUDY_STATUS_LABELS } from "@/lib/studies/pelvis-rop";
import { EXPORT_VERSION, TABLE_ORDER, TABLES } from "@/lib/studies/export-tables";

// Espace du gestionnaire de données : export pseudonymisé de l'étude.

export default async function DataPage() {
  const user = await currentUser();
  if (!user || user.role !== "DATA_MANAGER") redirect("/admin/login");
  const study = await prisma.study.findUnique({ where: { code: PELVIS_ROP.code } });
  const lastExport = await prisma.auditLog.findFirst({
    where: { action: "EXPORT_STUDY", outcome: "OK" },
    orderBy: { createdAt: "desc" },
  });
  const calendarDates = process.env.STUDY_EXPORT_CALENDAR_DATES === "1";

  return (
    <>
      <h1>Export de l’étude {PELVIS_ROP.code}</h1>
      {!study ? (
        <div className="card">
          <p>L’étude n’est pas encore créée dans l’application.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <dl className="record-meta">
              <div>
                <dt>Statut</dt>
                <dd>{STUDY_STATUS_LABELS[study.status] ?? study.status}</dd>
              </div>
              <div>
                <dt>Protocole</dt>
                <dd>{study.protocolVersion}</dd>
              </div>
              <div>
                <dt>Format</dt>
                <dd>{EXPORT_VERSION}</dd>
              </div>
              {study.lockedAt ? (
                <div>
                  <dt>Verrouillage</dt>
                  <dd>
                    {study.lockedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}
                    <br />
                    <span className="muted">Empreinte du contenu : </span>
                    <code>{study.lockManifestSha ?? "—"}</code>
                  </dd>
                </div>
              ) : null}
              {lastExport ? (
                <div>
                  <dt>Dernier export</dt>
                  <dd>{lastExport.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</dd>
                </div>
              ) : null}
            </dl>
            <p>
              <a className="btn" href="/api/admin/study-export">
                Télécharger l’export (archive ZIP)
              </a>
            </p>
            <p className="muted" style={{ maxWidth: 720 }}>
              Chaque téléchargement est journalisé avec son empreinte. Les sujets sans
              accord de participation actif, ou opposés à l’utilisation de leurs données,
              sont exclus. Les dates sont exprimées en jours d’étude (jour 0 = première
              séance){calendarDates
                ? " ; la date calendaire du jour 0 est incluse sur autorisation."
                : " ; aucune date calendaire n’est exportée."}{" "}
              Le texte libre n’est jamais exporté. Après verrouillage, un export sans
              date calendaire porte dans <code>manifest.csv</code> la même empreinte du
              contenu que celle affichée ci-dessus.
            </p>
          </div>
          <div className="card">
            <h2>Contenu de l’archive</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Fichier</th>
                    <th>Contenu</th>
                  </tr>
                </thead>
                <tbody>
                  {TABLE_ORDER.map((name) => (
                    <tr key={name}>
                      <td>
                        <code>{TABLES[name].file}</code>
                      </td>
                      <td>{TABLES[name].description}</td>
                    </tr>
                  ))}
                  <tr>
                    <td>
                      <code>dictionary.csv</code>
                    </td>
                    <td>Dictionnaire : chaque colonne de chaque fichier, son type et ses valeurs.</td>
                  </tr>
                  <tr>
                    <td>
                      <code>manifest.csv</code>
                    </td>
                    <td>
                      Versions, date de génération, effectifs exportés et exclus, nombre de
                      lignes et empreinte SHA-256 de chaque fichier.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}
