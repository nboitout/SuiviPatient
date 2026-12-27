import type { Metadata } from "next";
import Link from "next/link";
import PatientFlow from "@/components/PatientFlow";
import { FORMS, type FormDef } from "@/lib/questionnaires";
import { defaultPolicy, type UsabilityPolicy } from "@/lib/instruments";
import { currentUser } from "@/lib/auth";
import {
  buildDiaryForm,
  buildStudyForm,
  FormUnavailableError,
  isStudyTimepoint,
  POST_SESSION_FORM,
} from "@/lib/studies/forms";
import { STUDY_INDICATIONS, type DiaryType, type StudyIndication } from "@/lib/studies/pelvis-rop";
import { FORM_KIND_LABELS } from "@/lib/episodes";

export const metadata: Metadata = {
  title: "Aperçu des questionnaires — Suivi Patient R.O.P.",
  robots: { index: false, follow: true },
};

const choices = [
  { kind: "T0", label: "Questionnaire initial" },
  { kind: "D2", label: "Suivi à 48 h" },
  { kind: "D21", label: "Bilan à 3 semaines" },
];

const DIARIES: { type: DiaryType; label: string }[] = [
  { type: "BLADDER", label: "Carnet mictionnel" },
  { type: "STOOL", label: "Carnet des selles" },
  { type: "CYCLE", label: "Carnet de cycle" },
];
const TIMEPOINTS = ["STUDY_T0", "STUDY_S1", "STUDY_POST", "STUDY_MAIN", "STUDY_FINAL"] as const;

// Questionnaires de l'étude : affichés au public seulement s'ils sont
// utilisables (licence obtenue et texte officiel vérifié). Un compte connecté
// (praticien, institut, recherche) les voit aussi avec les libellés
// provisoires, signalés comme tels : rien n'est enregistré ici, et le recueil
// auprès des patients reste fermé (voir defaultPolicy).
function studyPreview(
  params: { carnet?: string; etude?: string; temps?: string },
  policy: UsabilityPolicy,
): {
  key: string;
  form: FormDef | null;
} | null {
  if (params.temps === "STUDY_POST")
    return { key: "STUDY_POST", form: POST_SESSION_FORM };
  try {
    if (params.carnet && DIARIES.some((d) => d.type === params.carnet))
      return {
        key: `carnet-${params.carnet}`,
        form: buildDiaryForm(params.carnet as DiaryType, { occurrence: 1, diaryDay: 1 }, policy),
      };
    if (
      params.etude &&
      Object.hasOwn(STUDY_INDICATIONS, params.etude) &&
      params.temps &&
      isStudyTimepoint(params.temps)
    )
      return {
        key: `${params.etude}-${params.temps}`,
        form: buildStudyForm(params.etude as StudyIndication, params.temps, policy),
      };
  } catch (error) {
    if (error instanceof FormUnavailableError) return { key: "indisponible", form: null };
    throw error;
  }
  return null;
}

export default async function QuestionnairePreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ questionnaire?: string; carnet?: string; etude?: string; temps?: string }>;
}) {
  const params = await searchParams;
  const { questionnaire } = params;
  const signedIn = Boolean(await currentUser());
  const study = studyPreview(params, signedIn ? { allowPendingText: true } : defaultPolicy());
  const kind = study ? "" : questionnaire === "D2" || questionnaire === "D21" ? questionnaire : "T0";
  return (
    <main className="container" style={{ paddingTop: 24 }}>
      <p><Link href="/">← Retour à l’accueil</Link></p>
      <div className="notice notice-info">
        <strong>Aperçu — aucune réponse enregistrée.</strong>
        <p>
          Découvrez les questions avec des réponses fictives. Cet aperçu ne crée
          aucun suivi et n’envoie rien à un praticien. Pour remplir votre propre
          questionnaire, utilisez votre lien personnel ou votre QR code.
        </p>
      </div>
      <nav className="action-row" aria-label="Choisir un questionnaire à découvrir">
        {choices.map((choice) => (
          <Link
            key={choice.kind}
            href={`/questionnaires/apercu?questionnaire=${choice.kind}`}
            className={kind === choice.kind ? "btn" : "btn btn-secondary"}
            aria-current={kind === choice.kind ? "page" : undefined}
          >
            {choice.label}
          </Link>
        ))}
      </nav>
      <details className="card" open={Boolean(study)} style={{ marginTop: 16 }}>
        <summary>Questionnaires de l’étude PELVIS-ROP</summary>
        <nav className="action-row" aria-label="Carnets de l’étude" style={{ marginTop: 12 }}>
          {DIARIES.map((d) => (
            <Link
              key={d.type}
              href={`/questionnaires/apercu?carnet=${d.type}`}
              className={params.carnet === d.type ? "btn" : "btn btn-secondary"}
            >
              {d.label}
            </Link>
          ))}
        </nav>
        <form action="/questionnaires/apercu" className="action-row" style={{ marginTop: 12 }}>
          <select name="etude" defaultValue={params.etude ?? "OAB"} aria-label="Indication">
            {Object.entries(STUDY_INDICATIONS).map(([value, def]) => (
              <option key={value} value={value}>
                {def.label}
              </option>
            ))}
          </select>
          <select name="temps" defaultValue={params.temps ?? "STUDY_T0"} aria-label="Temps de recueil">
            {TIMEPOINTS.map((t) => (
              <option key={t} value={t}>
                {FORM_KIND_LABELS[t]}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary" type="submit">
            Afficher
          </button>
        </form>
      </details>
      {study ? (
        study.form ? (
          <PatientFlow key={study.key} form={study.form} preview />
        ) : (
          <div className="notice notice-info" style={{ marginTop: 16 }}>
            Ce questionnaire n’est pas encore disponible en aperçu : il utilise des
            instruments validés dont la licence ou le texte officiel français ne sont
            pas encore en place. Connectez-vous à votre espace pour voir la version de
            travail.
          </div>
        )
      ) : (
        <PatientFlow key={kind} form={FORMS[kind]} preview />
      )}
    </main>
  );
}
