"use client";

// Inclusion PELVIS-ROP dans le formulaire de création d'épisode.
// La validation qui fait foi est côté serveur (lib/studies/enrolment.ts) ;
// l'éligibilité affichée ici n'est qu'une aide à la saisie.

import { useState } from "react";
import Link from "next/link";
import {
  eligibilityItems,
  PHYSICIAN_CONFIRMATIONS,
  PELVIS_ROP,
  STUDY_INDICATIONS,
  type StudyIndication,
} from "@/lib/studies/pelvis-rop";
import { Field, SelectOptions } from "./RegistryFields";

export default function StudyEnrolmentFields({
  today,
  enabled,
  onEnabledChange,
}: {
  today: string;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
}) {
  const [indication, setIndication] = useState<StudyIndication | "">("");
  const [eligibility, setEligibility] = useState<Record<string, "oui" | "non">>({});
  const [physicianConfirmation, setPhysicianConfirmation] = useState("");
  const [physicianConfirmedOn, setPhysicianConfirmedOn] = useState("");
  const [cycleAnchor, setCycleAnchor] = useState("");
  const [cycleLengthDays, setCycleLengthDays] = useState("28");
  const [consentAttested, setConsentAttested] = useState(false);

  const def = indication ? STUDY_INDICATIONS[indication] : null;
  const items = indication ? eligibilityItems(indication) : [];
  const answered = items.filter((i) => eligibility[i.id]);
  const failed = items.filter((i) => eligibility[i.id] && eligibility[i.id] !== i.expected);
  const usesCycle = def?.diaries.includes("CYCLE") ?? false;

  return (
    <fieldset className="registry-section">
      <legend>Étude PELVIS-ROP</legend>
      <label className="choice-item">
        <input
          type="checkbox"
          name="studyEnrol"
          checked={enabled}
          onChange={(e) => onEnabledChange(e.target.checked)}
        />
        <span>
          Inclure ce patient dans l’étude PELVIS-ROP (protocole {PELVIS_ROP.protocolVersion})
        </span>
      </label>
      {enabled ? (
        <>
          <input
            type="hidden"
            name="enrolment"
            value={JSON.stringify({
              studyIndication: indication,
              eligibility,
              physicianConfirmation,
              physicianConfirmedOn,
              cycleAnchor: usesCycle ? cycleAnchor : undefined,
              cycleLengthDays: usesCycle ? cycleLengthDays : undefined,
              consentAttested,
            })}
          />
          <p className="muted">
            L’épisode est créé dès maintenant, sans séance : le patient remplit le
            questionnaire initial{def?.diaries.includes("BLADDER") ? " et le carnet mictionnel" : ""}{" "}
            avant la première séance, que vous enregistrerez ensuite depuis la fiche épisode.
          </p>
          <Field id="studyIndication" label="Indication de l’étude *">
            <select
              id="studyIndication"
              required
              value={indication}
              onChange={(e) => {
                setIndication(e.target.value as StudyIndication);
                setEligibility({});
              }}
            >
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
          {def?.sex ? (
            <p className="field-help">
              Indication réservée aux patients de sexe {def.sex === "F" ? "féminin" : "masculin"}.
            </p>
          ) : null}
          {indication ? (
            <>
              {(["inclusion", "exclusion"] as const).map((kind) => (
                <div key={kind} className="registry-following">
                  <p className="field-label">
                    {kind === "inclusion"
                      ? "Critères d’inclusion (tous « oui »)"
                      : "Critères de non-inclusion (tous « non »)"}
                  </p>
                  {items
                    .filter((item) => item.kind === kind)
                    .map((item) => (
                      <fieldset key={item.id} className="choice-row">
                        <legend>{item.label}</legend>
                        {(["oui", "non"] as const).map((v) => (
                          <label key={v} className="choice-inline">
                            <input
                              type="radio"
                              name={`elig-${item.id}`}
                              checked={eligibility[item.id] === v}
                              onChange={() =>
                                setEligibility((current) => ({ ...current, [item.id]: v }))
                              }
                            />{" "}
                            {v === "oui" ? "Oui" : "Non"}
                          </label>
                        ))}
                      </fieldset>
                    ))}
                </div>
              ))}
              {failed.length > 0 ? (
                <p className="notice notice-danger" role="status">
                  Patient non éligible. Ne créez pas d’inclusion :{" "}
                  <Link href="/praticien/etude">inscrivez-le au journal de pré-inclusion</Link>.
                </p>
              ) : answered.length === items.length ? (
                <p className="notice notice-info" role="status">
                  Tous les critères sont remplis.
                </p>
              ) : null}
              <div className="form-grid">
                <Field id="physicianConfirmation" label="Confirmation médicale du diagnostic *">
                  <select
                    id="physicianConfirmation"
                    required
                    value={physicianConfirmation}
                    onChange={(e) => setPhysicianConfirmation(e.target.value)}
                  >
                    <option value="" disabled>
                      Choisir…
                    </option>
                    <SelectOptions options={PHYSICIAN_CONFIRMATIONS} />
                  </select>
                </Field>
                <Field id="physicianConfirmedOn" label="Date de la confirmation *">
                  <input
                    id="physicianConfirmedOn"
                    type="date"
                    required
                    max={today}
                    value={physicianConfirmedOn}
                    onChange={(e) => setPhysicianConfirmedOn(e.target.value)}
                  />
                </Field>
                {usesCycle ? (
                  <>
                    <Field id="cycleAnchor" label="Début des dernières règles *">
                      <input
                        id="cycleAnchor"
                        type="date"
                        required
                        max={today}
                        value={cycleAnchor}
                        onChange={(e) => setCycleAnchor(e.target.value)}
                      />
                    </Field>
                    <Field id="cycleLengthDays" label="Durée habituelle du cycle (jours) *">
                      <input
                        id="cycleLengthDays"
                        type="number"
                        required
                        min={21}
                        max={35}
                        value={cycleLengthDays}
                        onChange={(e) => setCycleLengthDays(e.target.value)}
                      />
                    </Field>
                  </>
                ) : null}
              </div>
              <label className="choice-item">
                <input
                  type="checkbox"
                  checked={consentAttested}
                  onChange={(e) => setConsentAttested(e.target.checked)}
                />
                <span>
                  J’ai remis la note d’information de l’étude au patient, répondu à ses
                  questions, et il accepte d’y participer. Il confirmera son accord en
                  ligne avant le premier questionnaire.
                </span>
              </label>
            </>
          ) : null}
        </>
      ) : null}
    </fieldset>
  );
}
