import Brand from "@/components/Brand";
import WorkspaceNav, { type WorkspaceMode } from "@/components/WorkspaceNav";
import { logoutAction } from "@/app/praticien/actions";

export default function WorkspaceShell({ mode, fullName, showStudy = false, children }: {
  mode: WorkspaceMode;
  fullName: string;
  showStudy?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rop-surface workspace">
      <a className="skip-link" href="#workspace-content">Aller au contenu</a>
      <header className="workspace-header">
        <Brand />
        <div className="workspace-account">
          <span className="workspace-user">{fullName}</span>
          <form action={logoutAction}><button className="btn btn-secondary btn-small" type="submit">Déconnexion</button></form>
        </div>
      </header>
      <div className="workspace-layout">
        <aside className="workspace-sidebar">
          <p className="eyebrow">
            {mode === "admin" ? "Administration" : mode === "data" ? "Données de recherche" : "Mon espace praticien"}
          </p>
          <WorkspaceNav mode={mode} showStudy={showStudy} />
          <div className="workspace-note">
            {mode === "admin" ? <><strong>Une vue sur le réseau.</strong><p>Praticiens, activité et tendances collectives, dans un même espace.</p></> : mode === "data" ? <><strong>Des données pseudonymisées.</strong><p>Tables de l’étude, manifeste et dictionnaire, sans identifiant direct.</p></> : <><strong>Un espace personnel.</strong><p>Retrouvez les dossiers et les réponses de vos patients.</p></>}
          </div>
        </aside>
        <main id="workspace-content" className="workspace-content">{children}</main>
      </div>
    </div>
  );
}
