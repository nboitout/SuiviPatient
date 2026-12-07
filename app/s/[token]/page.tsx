import { findEpisodeByToken, currentOpenTask, nextUpcomingTask, taskLabel } from "@/lib/episodes";
import { defaultPolicy } from "@/lib/instruments";
import { FormUnavailableError, resolveTaskForm } from "@/lib/studies/forms";
import { STUDY_CONSENT } from "@/lib/studies/consent-texts";
import PatientFlow from "@/components/PatientFlow";

// Page patient : résout le lien sécurisé et présente le bon questionnaire.
// Aucun compte patient — le jeton haute entropie est la seule clé (PAT-01).

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="container">
      <div className="card" style={{ marginTop: 40 }}>
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}

export default async function PatientPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const episode = await findEpisodeByToken(token);

  if (!episode) {
    return (
      <Message title="Lien invalide ou expiré">
        <p>
          Ce lien de suivi n&apos;est plus valide. Si vous pensez qu&apos;il s&apos;agit
          d&apos;une erreur, contactez votre praticien qui pourra vous générer un nouveau
          lien.
        </p>
      </Message>
    );
  }

  const enrolment = episode.enrolment;
  if (enrolment && (enrolment.study.status === "LOCKED" || enrolment.status === "WITHDRAWN")) {
    return (
      <Message title="Suivi terminé">
        <p>Le recueil de l&apos;étude est terminé pour ce suivi. Merci pour votre participation.</p>
      </Message>
    );
  }

  const completedTaskIds = episode.responses.map((r) => r.formTaskId);
  const task = currentOpenTask(episode.formTasks, completedTaskIds);

  if (!task) {
    // Rien à remplir maintenant : afficher la prochaine échéance
    const next = nextUpcomingTask(episode.formTasks, completedTaskIds);
    return (
      <Message title="Merci !">
        {next ? (
          <p>
            Vous avez répondu à tous les questionnaires disponibles pour le moment. Le
            prochain ({taskLabel(next)}) sera accessible à partir du{" "}
            <strong>{next.openFrom.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</strong>{" "}
            via ce même lien.
          </p>
        ) : (
          <p>Votre suivi est complet. Merci pour votre participation.</p>
        )}
        <p className="muted">
          Ce questionnaire ne remplace pas un avis médical. En cas de symptômes sévères,
          inhabituels ou inquiétants, contactez un médecin ou le 15 (SAMU).
        </p>
      </Message>
    );
  }

  let form;
  try {
    form = resolveTaskForm(task, enrolment?.studyIndication ?? null, defaultPolicy());
  } catch (error) {
    if (!(error instanceof FormUnavailableError)) throw error;
    return (
      <Message title="Questionnaire bientôt disponible">
        <p>
          Ce questionnaire n&apos;est pas encore disponible. Votre praticien en est informé ;
          revenez plus tard avec le même lien.
        </p>
      </Message>
    );
  }

  const active = (type: string) =>
    episode.consents.some((c) => c.type === type && c.granted && !c.withdrawnAt);
  const needsStudyConsent = Boolean(enrolment) && !active("STUDY_PARTICIPATION");

  return (
    <main className="container">
      <PatientFlow
        token={token}
        taskId={task.id}
        form={JSON.parse(JSON.stringify(form))}
        needsConsent={!active("OUTCOMES_MONITORING") || needsStudyConsent}
        studyConsent={needsStudyConsent ? STUDY_CONSENT : null}
        hasContact={Boolean(episode.contact?.email || episode.contact?.phone)}
      />
    </main>
  );
}
