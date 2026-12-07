"use client";

import { useRegistryForm } from "./useRegistryForm";
import {
  withdrawFromStudyAction,
  type StudyActionState,
} from "@/app/praticien/study-actions";
import { DATA_RETENTION, WITHDRAWAL_REASONS } from "@/lib/studies/pelvis-rop";
import { Field, SelectOptions } from "./RegistryFields";

export default function StudyWithdrawalForm({ episodeId }: { episodeId: string }) {
  const { state, submit, pending } = useRegistryForm<StudyActionState>(
    withdrawFromStudyAction.bind(null, episodeId),
    {},
  );
  if (state.ok)
    return (
      <p className="notice notice-info" role="status">
        Retrait enregistré. Les questionnaires et rappels à venir sont annulés.
      </p>
    );
  return (
    <details>
      <summary>Retirer le patient de l’étude</summary>
      <form onSubmit={submit} className="registry-following">
        <p className="muted">
          Le recueil de l’étude s’arrête : le lien patient ne propose plus de
          questionnaire. Les événements indésirables restent déclarables et suivis.
          Pour continuer à suivre le patient hors étude, créez un nouvel épisode.
        </p>
        <Field id="withdrawal-reason" label="Motif du retrait *">
          <select id="withdrawal-reason" name="reason" required defaultValue="">
            <option value="" disabled>
              Choisir…
            </option>
            <SelectOptions options={WITHDRAWAL_REASONS} />
          </select>
        </Field>
        <fieldset className="choice-row">
          <legend>Données déjà recueillies *</legend>
          {Object.entries(DATA_RETENTION).map(([value, label]) => (
            <label key={value} className="choice-item">
              <input type="radio" name="dataRetention" value={value} required /> {label}
            </label>
          ))}
        </fieldset>
        <label className="choice-item">
          <input type="checkbox" name="confirm" required />
          <span>Je confirme le retrait. Il ne peut pas être annulé depuis l’application.</span>
        </label>
        {state.error ? (
          <p className="notice notice-danger" role="alert">
            {state.error}
          </p>
        ) : null}
        <button className="btn btn-danger" type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer le retrait"}
        </button>
      </form>
    </details>
  );
}
