"use client";

import { useRegistryForm } from "./useRegistryForm";
import { endStudyCourseAction, type StudyActionState } from "@/app/praticien/study-actions";
import { COURSE_END_REASONS } from "@/lib/studies/pelvis-rop";

export default function StudyCourseEndForm({ episodeId }: { episodeId: string }) {
  const { state, submit, pending } = useRegistryForm<StudyActionState>(
    endStudyCourseAction.bind(null, episodeId),
    {},
  );
  return (
    <details>
      <summary>Décision à J3-J4 : terminer la cure</summary>
      <form onSubmit={submit} className="registry-following">
        <p className="muted">
          Pour poursuivre, enregistrez simplement la séance suivante. Sinon, indiquez
          pourquoi la cure s’arrête.
        </p>
        <fieldset className="choice-row">
          <legend>Décision *</legend>
          {Object.entries(COURSE_END_REASONS).map(([value, label]) => (
            <label key={value} className="choice-item">
              <input type="radio" name="reason" value={value} required /> {label}
            </label>
          ))}
        </fieldset>
        {state.error ? (
          <p className="notice notice-danger" role="alert">
            {state.error}
          </p>
        ) : null}
        <button className="btn" type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer la décision"}
        </button>
      </form>
    </details>
  );
}
