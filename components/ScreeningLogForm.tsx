"use client";

// Journal de pré-inclusion : patients pré-sélectionnés non inclus.
// Aucun identifiant : seuls la date, l'indication, l'issue et le motif.

import { useState } from "react";
import { useRegistryForm } from "./useRegistryForm";
import {
  recordScreeningAction,
  type StudyActionState,
} from "@/app/praticien/study-actions";
import { AGE_BANDS } from "@/lib/questionnaires";
import {
  SCREENING_OUTCOME_LABELS,
  SCREENING_REASONS,
  STUDY_INDICATIONS,
} from "@/lib/studies/pelvis-rop";
import { Field, SelectOptions } from "./RegistryFields";

const OUTCOMES = {
  INELIGIBLE: SCREENING_OUTCOME_LABELS.INELIGIBLE,
  DECLINED: SCREENING_OUTCOME_LABELS.DECLINED,
  NOT_APPROACHED: SCREENING_OUTCOME_LABELS.NOT_APPROACHED,
};

export default function ScreeningLogForm({ today }: { today: string }) {
  const { state, submit, pending } = useRegistryForm<StudyActionState>(
    recordScreeningAction,
    {},
  );
  const [outcome, setOutcome] = useState("INELIGIBLE");
  return (
    <form onSubmit={submit} key={state.saved ?? 0}>
      <div className="form-grid">
        <Field id="screenedOn" label="Date *">
          <input id="screenedOn" name="screenedOn" type="date" required max={today} defaultValue={today} />
        </Field>
        <Field id="screen-indication" label="Indication envisagée *">
          <select id="screen-indication" name="studyIndication" required defaultValue="">
            <option value="" disabled>
              Choisir…
            </option>
            {Object.entries(STUDY_INDICATIONS).map(([value, d]) => (
              <option key={value} value={value}>
                {d.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="outcome" label="Issue *">
          <select
            id="outcome"
            name="outcome"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          >
            <SelectOptions options={OUTCOMES} />
          </select>
        </Field>
        <Field id="reasonCode" label={outcome === "NOT_APPROACHED" ? "Motif" : "Motif *"}>
          <select id="reasonCode" name="reasonCode" required={outcome !== "NOT_APPROACHED"} defaultValue="">
            <option value="">Choisir…</option>
            <SelectOptions options={SCREENING_REASONS} />
          </select>
        </Field>
        <Field id="screen-age" label="Tranche d’âge">
          <select id="screen-age" name="ageBand" defaultValue="">
            <option value="">Non renseignée</option>
            {AGE_BANDS.map((b) => (
              <option key={b} value={b}>
                {b} ans
              </option>
            ))}
          </select>
        </Field>
        <Field id="screen-sex" label="Sexe">
          <select id="screen-sex" name="sex" defaultValue="">
            <option value="">Non renseigné</option>
            <option value="F">Femme</option>
            <option value="M">Homme</option>
            <option value="X">Autre / ne souhaite pas répondre</option>
          </select>
        </Field>
      </div>
      {state.error ? (
        <p className="notice notice-danger" role="alert">
          {state.error}
        </p>
      ) : state.ok ? (
        <p className="notice notice-info" role="status">
          Entrée ajoutée au journal.
        </p>
      ) : null}
      <button className="btn" disabled={pending}>
        {pending ? "Enregistrement…" : "Ajouter au journal"}
      </button>
    </form>
  );
}
