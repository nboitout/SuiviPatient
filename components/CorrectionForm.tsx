"use client";

// Correction tracée d'une donnée d'étude : les valeurs actuelles sont
// préremplies, seules les valeurs changées sont enregistrées, avec le motif.

import { useState } from "react";
import Link from "next/link";
import { useRegistryForm } from "./useRegistryForm";
import {
  correctStudyDataAction,
  type StudyActionState,
} from "@/app/praticien/study-actions";
import { CORRECTION_KINDS, type CorrectionKind } from "@/lib/correction-fields";
import { Field, SelectOptions } from "./RegistryFields";

export interface CorrectionFieldView {
  key: string;
  label: string;
  kind: "choice" | "territory" | "integer" | "number" | "date";
  options?: Record<string, string>;
  min?: number;
  max?: number;
  nullable?: boolean;
  value: string;
}

export default function CorrectionForm({
  episodeId,
  objectType,
  objectId,
  kinds,
  fields,
  today,
}: {
  episodeId: string;
  objectType: string;
  objectId: string;
  kinds: CorrectionKind[];
  fields: CorrectionFieldView[];
  today: string;
}) {
  const { state, submit, pending } = useRegistryForm<StudyActionState>(
    correctStudyDataAction.bind(null, episodeId),
    {},
  );
  const initial = Object.fromEntries(fields.map((f) => [f.key, f.value]));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [kind, setKind] = useState<CorrectionKind>(kinds[0]);
  const [reason, setReason] = useState("");
  const changed = fields.filter((f) => values[f.key] !== f.value);

  if (state.ok)
    return (
      <div className="card">
        <h2>Modification enregistrée</h2>
        <p>
          L’ancienne et la nouvelle valeur, le motif, la date et votre identité sont
          conservés dans l’historique des corrections de l’épisode.
        </p>
        <Link className="btn" href={`/praticien/episode/${episodeId}`}>
          Revenir à l’épisode
        </Link>
      </div>
    );

  return (
    <form onSubmit={submit} className="card">
      <input
        type="hidden"
        name="correction"
        value={JSON.stringify({
          objectType,
          objectId,
          kind,
          reason,
          values: Object.fromEntries(changed.map((f) => [f.key, values[f.key]])),
        })}
      />
      {kinds.length > 1 ? (
        <fieldset className="choice-row">
          <legend>Nature de la modification *</legend>
          {kinds.map((k) => (
            <label key={k} className="choice-inline">
              <input
                type="radio"
                name="kind"
                checked={kind === k}
                onChange={() => setKind(k)}
              />{" "}
              {CORRECTION_KINDS[k]}
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="form-grid">
        {fields.map((f) => {
          const id = `corr-${f.key}`;
          const set = (value: string) => setValues((v) => ({ ...v, [f.key]: value }));
          const label = `${f.label}${values[f.key] !== f.value ? " (modifié)" : ""}`;
          return (
            <Field key={f.key} id={id} label={label}>
              {f.kind === "choice" || f.kind === "territory" ? (
                <select id={id} value={values[f.key]} onChange={(e) => set(e.target.value)}>
                  {f.value === "" ? <option value="">Non renseigné</option> : null}
                  <SelectOptions options={f.options ?? {}} />
                </select>
              ) : f.kind === "date" ? (
                <input
                  id={id}
                  type="date"
                  max={today}
                  required={!f.nullable}
                  value={values[f.key]}
                  onChange={(e) => set(e.target.value)}
                />
              ) : (
                <input
                  id={id}
                  type="number"
                  min={f.min}
                  max={f.max}
                  step={f.kind === "integer" ? 1 : "any"}
                  required={!f.nullable}
                  value={values[f.key]}
                  onChange={(e) => set(e.target.value)}
                />
              )}
            </Field>
          );
        })}
      </div>
      <Field
        id="corr-reason"
        label="Motif *"
        help="Expliquez l’erreur ou l’information nouvelle, sans nom ni autre information identifiante."
      >
        <textarea
          id="corr-reason"
          required
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      {state.error ? (
        <p className="notice notice-danger" role="alert">
          {state.error}
        </p>
      ) : null}
      <button className="btn" type="submit" disabled={pending || changed.length === 0}>
        {pending
          ? "Enregistrement…"
          : changed.length === 0
            ? "Aucune valeur modifiée"
            : `Enregistrer ${changed.length} modification(s)`}
      </button>
    </form>
  );
}
