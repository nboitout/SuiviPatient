"use client";

import { useRegistryForm } from "./useRegistryForm";
import {
  acknowledgeAdverseEventAction,
  addInvestigatorAction,
  setInvestigatorActiveAction,
  updateStudyAction,
  type AdminStudyState,
} from "@/app/admin/study-actions";
import { Field } from "./RegistryFields";

export function StudySettingsForm({
  status,
  targetN,
  registrationRef,
}: {
  status: string;
  targetN: number | null;
  registrationRef: string | null;
}) {
  const { state, submit, pending } = useRegistryForm<AdminStudyState>(updateStudyAction, {});
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <Field id="study-status" label="Statut">
          <select id="study-status" name="status" defaultValue={status}>
            <option value="DRAFT">En préparation</option>
            <option value="RECRUITING">Inclusions ouvertes</option>
          </select>
        </Field>
        <Field id="targetN" label="Effectif cible">
          <input id="targetN" name="targetN" type="number" min={1} defaultValue={targetN ?? ""} />
        </Field>
        <Field
          id="registrationRef"
          label="Enregistrement public (ex. ClinicalTrials.gov, OSF)"
        >
          <input id="registrationRef" name="registrationRef" maxLength={120} defaultValue={registrationRef ?? ""} />
        </Field>
      </div>
      {state.error ? (
        <p className="notice notice-danger" role="alert">
          {state.error}
        </p>
      ) : state.ok ? (
        <p className="notice notice-info" role="status">
          Étude mise à jour.
        </p>
      ) : null}
      <button className="btn" disabled={pending}>
        {pending ? "Enregistrement…" : "Enregistrer"}
      </button>
    </form>
  );
}

export function AddInvestigatorForm({
  practitioners,
  today,
}: {
  practitioners: { id: string; fullName: string }[];
  today: string;
}) {
  const { state, submit, pending } = useRegistryForm<AdminStudyState>(addInvestigatorAction, {});
  if (practitioners.length === 0)
    return <p className="muted">Tous les praticiens actifs sont déjà investigateurs.</p>;
  return (
    <form onSubmit={submit}>
      <div className="form-grid">
        <Field id="investigator" label="Praticien">
          <select id="investigator" name="practitionerId" required defaultValue="">
            <option value="" disabled>
              Choisir…
            </option>
            {practitioners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </select>
        </Field>
        <Field id="trainedOn" label="Formé(e) au protocole le">
          <input id="trainedOn" name="trainedOn" type="date" required max={today} />
        </Field>
      </div>
      {state.error ? (
        <p className="notice notice-danger" role="alert">
          {state.error}
        </p>
      ) : null}
      <button className="btn btn-secondary" disabled={pending}>
        {pending ? "Ajout…" : "Ajouter comme investigateur"}
      </button>
    </form>
  );
}

export function InvestigatorToggle({ id, active }: { id: string; active: boolean }) {
  return (
    <form action={setInvestigatorActiveAction.bind(null, id, !active)}>
      <button className="btn btn-secondary btn-small" type="submit">
        {active ? "Désactiver" : "Réactiver"}
      </button>
    </form>
  );
}

export function AcknowledgeAdverseEventForm({
  id,
  acknowledged,
  today,
}: {
  id: string;
  acknowledged: boolean;
  today: string;
}) {
  const { state, submit, pending } = useRegistryForm<AdminStudyState>(
    acknowledgeAdverseEventAction.bind(null, id),
    {},
  );
  return (
    <form onSubmit={submit} className="action-row">
      <label className="choice-inline">
        Promoteur notifié le{" "}
        <input type="date" name="sponsorNotifiedOn" max={today} style={{ width: "auto" }} />
      </label>
      <button className="btn btn-small" disabled={pending}>
        {acknowledged ? "Enregistrer" : "Prendre en compte"}
      </button>
      {state.error ? <span className="field-error">{state.error}</span> : null}
    </form>
  );
}
