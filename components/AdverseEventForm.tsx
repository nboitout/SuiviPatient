"use client";

import { useState } from "react";
import Link from "next/link";
import { useRegistryForm } from "./useRegistryForm";
import {
  recordAdverseEventAction,
  type StudyActionState,
} from "@/app/praticien/study-actions";
import {
  AE_ACTIONS,
  AE_OUTCOME,
  AE_RELATEDNESS,
  AE_SERIOUS_CRITERIA,
  AE_SEVERITY,
} from "@/lib/adverse-event-labels";
import { Field, SelectOptions } from "./RegistryFields";

export default function AdverseEventForm({
  episodeId,
  alertId,
  sessions,
  today,
  minDate,
}: {
  episodeId: string;
  alertId: string | null;
  sessions: { id: string; label: string }[];
  today: string;
  minDate: string;
}) {
  const { state, submit, pending } = useRegistryForm<StudyActionState>(
    recordAdverseEventAction.bind(null, episodeId),
    {},
  );
  const [event, setEvent] = useState({
    onsetDate: "",
    description: "",
    serious: false,
    seriousCriteria: [] as string[],
    severity: "",
    relatedness: "",
    actionTaken: "",
    outcome: "",
    resolvedOn: "",
    sessionId: sessions.at(-1)?.id ?? "",
    alertId,
  });
  const set = (patch: Partial<typeof event>) => setEvent((e) => ({ ...e, ...patch }));

  if (state.ok)
    return (
      <div className="card">
        <h2>Événement enregistré</h2>
        {event.serious ? (
          <p className="notice notice-danger">
            Événement grave : l’équipe de vigilance de l’étude a été prévenue. Suivez
            aussi la procédure de déclaration prévue par le protocole.
          </p>
        ) : null}
        <Link className="btn" href={`/praticien/episode/${episodeId}`}>
          Revenir à l’épisode
        </Link>
      </div>
    );

  return (
    <form onSubmit={submit} className="card">
      <input type="hidden" name="adverseEvent" value={JSON.stringify(event)} />
      <div className="form-grid">
        <Field id="onsetDate" label="Date de début *">
          <input
            id="onsetDate"
            type="date"
            required
            min={minDate}
            max={today}
            value={event.onsetDate}
            onChange={(e) => set({ onsetDate: e.target.value })}
          />
        </Field>
        <Field id="sessionId" label="Séance précédant l’événement">
          <select
            id="sessionId"
            value={event.sessionId}
            onChange={(e) => set({ sessionId: e.target.value })}
          >
            <option value="">Aucune / non applicable</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field
        id="description"
        label="Description *"
        help="Décrivez les symptômes et leur déroulement, sans nom ni autre information identifiante."
      >
        <textarea
          id="description"
          required
          maxLength={1000}
          value={event.description}
          onChange={(e) => set({ description: e.target.value })}
        />
      </Field>
      <div className="form-grid">
        <Field id="severity" label="Intensité *">
          <select
            id="severity"
            required
            value={event.severity}
            onChange={(e) => set({ severity: e.target.value })}
          >
            <option value="" disabled>
              Choisir…
            </option>
            <SelectOptions options={AE_SEVERITY} />
          </select>
        </Field>
        <Field id="relatedness" label="Lien avec la séance *">
          <select
            id="relatedness"
            required
            value={event.relatedness}
            onChange={(e) => set({ relatedness: e.target.value })}
          >
            <option value="" disabled>
              Choisir…
            </option>
            <SelectOptions options={AE_RELATEDNESS} />
          </select>
        </Field>
        <Field id="actionTaken" label="Mesure prise *">
          <select
            id="actionTaken"
            required
            value={event.actionTaken}
            onChange={(e) => set({ actionTaken: e.target.value })}
          >
            <option value="" disabled>
              Choisir…
            </option>
            <SelectOptions options={AE_ACTIONS} />
          </select>
        </Field>
        <Field id="outcome" label="Évolution à ce jour *">
          <select
            id="outcome"
            required
            value={event.outcome}
            onChange={(e) => set({ outcome: e.target.value })}
          >
            <option value="" disabled>
              Choisir…
            </option>
            <SelectOptions options={AE_OUTCOME} />
          </select>
        </Field>
        {["RECOVERED", "RECOVERED_WITH_SEQUELAE", "FATAL"].includes(event.outcome) ? (
          <Field id="resolvedOn" label="Date de résolution">
            <input
              id="resolvedOn"
              type="date"
              min={event.onsetDate || minDate}
              max={today}
              value={event.resolvedOn}
              onChange={(e) => set({ resolvedOn: e.target.value })}
            />
          </Field>
        ) : null}
      </div>
      <label className="choice-item">
        <input
          type="checkbox"
          checked={event.serious}
          onChange={(e) =>
            set({ serious: e.target.checked, seriousCriteria: e.target.checked ? event.seriousCriteria : [] })
          }
        />
        <span>
          <strong>Événement grave</strong> (décès, mise en jeu du pronostic vital,
          hospitalisation, handicap durable, anomalie congénitale ou autre événement
          médicalement important)
        </span>
      </label>
      {event.serious ? (
        <fieldset className="zone-card">
          <legend>Critères de gravité *</legend>
          <div className="choice-list">
            {Object.entries(AE_SERIOUS_CRITERIA).map(([value, label]) => (
              <label key={value} className="choice-item">
                <input
                  type="checkbox"
                  checked={event.seriousCriteria.includes(value)}
                  onChange={(e) =>
                    set({
                      seriousCriteria: e.target.checked
                        ? [...event.seriousCriteria, value]
                        : event.seriousCriteria.filter((c) => c !== value),
                    })
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {state.error ? (
        <p className="notice notice-danger" role="alert">
          {state.error}
        </p>
      ) : null}
      <button className="btn" disabled={pending}>
        {pending ? "Enregistrement…" : "Enregistrer l’événement"}
      </button>
    </form>
  );
}
