"use client";

import { useState } from "react";
import { INTENSITIES, SIDES, SITES } from "@/lib/registry";
import {
  coreAdherence,
  FIDELITY_CHECKLIST,
  FORCE_BANDS,
  PROTOCOL_LEVELS,
  ZONE_ROLES,
} from "@/lib/studies/pelvis-rop";
import { Field, SelectOptions } from "./RegistryFields";

const newZone = (key: number) => ({
  key,
  site: "podal",
  zoneLabel: "",
  side: "gauche",
  technique: "",
  intensity: "non_evaluee",
  durationSeconds: "",
  findingsBefore: "",
  findingsAfter: "",
  territoryCode: "",
  protocolLevel: "",
  zoneRole: "",
  forceBand: "",
  forceNewtons: "",
});
type ZoneDraft = ReturnType<typeof newZone>;

export interface CatalogueTerritory {
  code: string;
  site: string;
  label: string;
  gateway: string;
  gatewayLabel: string;
  landmarks: string;
}

export interface StudySessionContext {
  subjectRef: string;
  // Première séance de l'étude : contrôle du questionnaire initial.
  firstSession: boolean;
  baselineDone: boolean;
  // Catalogue des territoires actif (null si aucun n'est activé).
  catalogVersion: string | null;
  territories: CatalogueTerritory[];
}

export default function TreatmentSessionFields({
  nextIndex = 1,
  today,
  protocolVersion = "protocole-v1.0",
  study = null,
}: {
  nextIndex?: number;
  today: string;
  protocolVersion?: string;
  study?: StudySessionContext | null;
}) {
  const [session, setSession] = useState({
    sessionIndex: nextIndex,
    performedAt: today,
    startTime: "",
    baselineMissingAck: false,
    fidelity: {} as Record<string, "oui" | "non">,
    protocolVersion,
    atlasVersion: "",
    durationMinutes: "",
    deviations: "",
    immediateResponse: "",
    concurrentCareChanges: "",
  });
  const [zones, setZones] = useState<ZoneDraft[]>([newZone(0)]);
  const gateways = study
    ? [...new Map(study.territories.map((t) => [t.gateway, t.gatewayLabel])).entries()]
    : [];
  const territoryByCode = new Map(study?.territories.map((t) => [t.code, t]) ?? []);
  function chooseTerritory(key: number, code: string) {
    const territory = territoryByCode.get(code);
    setZones((current) =>
      current.map((zone) =>
        zone.key === key
          ? {
              ...zone,
              territoryCode: code,
              site: territory?.site ?? zone.site,
              zoneLabel: territory?.label ?? zone.zoneLabel,
            }
          : zone,
      ),
    );
  }
  const [nextKey, setNextKey] = useState(1);
  function updateZone(
    key: number,
    field: keyof Omit<ZoneDraft, "key">,
    value: string,
  ) {
    setZones((current) =>
      current.map((zone) =>
        zone.key === key ? { ...zone, [field]: value } : zone,
      ),
    );
  }
  function move(index: number, delta: number) {
    setZones((current) => {
      const next = [...current];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      return next;
    });
  }
  return (
    <fieldset className="registry-section">
      <legend>Séance réalisée</legend>
      <p className="muted">
        Décrivez les gestes effectués. L’ordre des zones correspond à l’ordre de
        traitement.
      </p>
      <input
        type="hidden"
        name="session"
        value={JSON.stringify({ ...session, zones })}
      />
      <div className="form-grid">
        <Field id="sessionIndex" label="Numéro dans cet épisode *">
          <input
            id="sessionIndex"
            type="number"
            min={1}
            max={1000}
            required
            value={session.sessionIndex}
            onChange={(e) =>
              setSession({ ...session, sessionIndex: Number(e.target.value) })
            }
          />
        </Field>
        <Field id="performedAt" label="Date de séance *">
          <input
            id="performedAt"
            type="date"
            required
            max={today}
            value={session.performedAt}
            onChange={(e) =>
              setSession({ ...session, performedAt: e.target.value })
            }
          />
        </Field>
        {study ? (
          <Field id="startTime" label="Heure de début de la séance *">
            <input
              id="startTime"
              type="time"
              required
              value={session.startTime}
              onChange={(e) =>
                setSession({ ...session, startTime: e.target.value })
              }
            />
          </Field>
        ) : null}
        <Field id="durationMinutes" label="Durée totale (minutes) *">
          <input
            id="durationMinutes"
            type="number"
            required
            min={1}
            max={240}
            value={session.durationMinutes}
            onChange={(e) =>
              setSession({ ...session, durationMinutes: e.target.value })
            }
          />
        </Field>
        <Field id="protocolVersion" label="Protocole / version appliquée *">
          <input
            id="protocolVersion"
            required
            maxLength={100}
            value={session.protocolVersion}
            onChange={(e) =>
              setSession({ ...session, protocolVersion: e.target.value })
            }
          />
        </Field>
      </div>
      {study?.firstSession ? (
        study.baselineDone ? (
          <p className="notice notice-info">
            Première séance de l’étude ({study.subjectRef}) : le questionnaire
            initial a bien été rempli. L’heure de début permet de vérifier
            qu’il précède la séance.
          </p>
        ) : (
          <div className="notice notice-danger">
            <p>
              Le patient {study.subjectRef} n’a pas encore rempli le questionnaire
              initial de l’étude. Il doit le faire avant la première séance.
              Si la séance a déjà eu lieu, cochez la case ci-dessous : l’écart
              au protocole sera consigné.
            </p>
            <label className="choice-item" style={{ marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={session.baselineMissingAck}
                onChange={(e) =>
                  setSession({ ...session, baselineMissingAck: e.target.checked })
                }
              />
              <span>
                La séance a eu lieu sans questionnaire initial : enregistrer l’écart
                au protocole.
              </span>
            </label>
          </div>
        )
      ) : null}
      <Field
        id="atlasVersion"
        label="Cartographie utilisée : ouvrage, édition ou version"
        help="Renseignez la référence utilisée, si applicable, pour conserver les mêmes repères dans le temps."
      >
        <input
          id="atlasVersion"
          maxLength={160}
          value={session.atlasVersion}
          onChange={(e) =>
            setSession({ ...session, atlasVersion: e.target.value })
          }
        />
      </Field>
      {zones.map((zone, index) => (
        <fieldset className="zone-card" key={zone.key}>
          <legend>Zone {index + 1}</legend>
          {study ? (
            <>
              <Field id={`territory-${zone.key}`} label="Territoire du catalogue *">
                <select
                  id={`territory-${zone.key}`}
                  required
                  value={zone.territoryCode}
                  onChange={(e) => chooseTerritory(zone.key, e.target.value)}
                >
                  <option value="" disabled>
                    Choisir…
                  </option>
                  {gateways.map(([gateway, gatewayLabel]) => (
                    <optgroup key={gateway} label={gatewayLabel}>
                      {study.territories
                        .filter((t) => t.gateway === gateway)
                        .map((t) => (
                          <option key={t.code} value={t.code}>
                            {t.label}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
              {territoryByCode.get(zone.territoryCode) ? (
                <p className="field-help">
                  {territoryByCode.get(zone.territoryCode)!.landmarks}
                </p>
              ) : null}
            </>
          ) : null}
          <div className="form-grid">
            {study ? (
              <>
                <Field id={`level-${zone.key}`} label="Niveau du protocole *">
                  <select
                    id={`level-${zone.key}`}
                    required
                    value={zone.protocolLevel}
                    onChange={(e) => updateZone(zone.key, "protocolLevel", e.target.value)}
                  >
                    <option value="" disabled>
                      Choisir…
                    </option>
                    <SelectOptions options={PROTOCOL_LEVELS} />
                  </select>
                </Field>
                <Field id={`role-${zone.key}`} label="Rôle de la zone *">
                  <select
                    id={`role-${zone.key}`}
                    required
                    value={zone.zoneRole}
                    onChange={(e) => updateZone(zone.key, "zoneRole", e.target.value)}
                  >
                    <option value="" disabled>
                      Choisir…
                    </option>
                    <SelectOptions options={ZONE_ROLES} />
                  </select>
                </Field>
                <Field id={`force-${zone.key}`} label="Force appliquée *">
                  <select
                    id={`force-${zone.key}`}
                    required
                    value={zone.forceBand}
                    onChange={(e) => updateZone(zone.key, "forceBand", e.target.value)}
                  >
                    <option value="" disabled>
                      Choisir…
                    </option>
                    <SelectOptions options={FORCE_BANDS} />
                  </select>
                </Field>
                <Field
                  id={`newtons-${zone.key}`}
                  label="Force mesurée (N), si mesurée"
                >
                  <input
                    id={`newtons-${zone.key}`}
                    type="number"
                    min={0.1}
                    max={200}
                    step={0.1}
                    value={zone.forceNewtons}
                    onChange={(e) => updateZone(zone.key, "forceNewtons", e.target.value)}
                  />
                </Field>
              </>
            ) : (
              <Field id={`site-${zone.key}`} label="Site *">
                <select
                  id={`site-${zone.key}`}
                  value={zone.site}
                  onChange={(e) => updateZone(zone.key, "site", e.target.value)}
                >
                  <SelectOptions options={SITES} />
                </select>
              </Field>
            )}
            <Field id={`side-${zone.key}`} label="Côté *">
              <select
                id={`side-${zone.key}`}
                value={zone.side}
                onChange={(e) => updateZone(zone.key, "side", e.target.value)}
              >
                <SelectOptions options={SIDES} />
              </select>
            </Field>
            {study ? null : (
              <Field
                id={`zone-${zone.key}`}
                label="Zone ROP / repère anatomique *"
              >
                <input
                  id={`zone-${zone.key}`}
                  required
                  maxLength={160}
                  value={zone.zoneLabel}
                  onChange={(e) =>
                    updateZone(zone.key, "zoneLabel", e.target.value)
                  }
                />
              </Field>
            )}
            <Field
              id={`technique-${zone.key}`}
              label="Geste / technique utilisée *"
            >
              <input
                id={`technique-${zone.key}`}
                required
                maxLength={160}
                value={zone.technique}
                onChange={(e) =>
                  updateZone(zone.key, "technique", e.target.value)
                }
              />
            </Field>
            <Field id={`intensity-${zone.key}`} label="Intensité observée">
              <select
                id={`intensity-${zone.key}`}
                value={zone.intensity}
                onChange={(e) =>
                  updateZone(zone.key, "intensity", e.target.value)
                }
              >
                <SelectOptions options={INTENSITIES} />
              </select>
            </Field>
            <Field
              id={`duration-${zone.key}`}
              label={study ? "Durée sur cette zone (secondes) *" : "Durée sur cette zone (secondes)"}
            >
              <input
                id={`duration-${zone.key}`}
                required={Boolean(study)}
                type="number"
                min={1}
                max={14400}
                value={zone.durationSeconds}
                onChange={(e) =>
                  updateZone(zone.key, "durationSeconds", e.target.value)
                }
              />
            </Field>
            <Field
              id={`before-${zone.key}`}
              label="Observation tissulaire avant"
            >
              <textarea
                id={`before-${zone.key}`}
                maxLength={500}
                value={zone.findingsBefore}
                onChange={(e) =>
                  updateZone(zone.key, "findingsBefore", e.target.value)
                }
              />
            </Field>
            <Field
              id={`after-${zone.key}`}
              label="Observation tissulaire après"
            >
              <textarea
                id={`after-${zone.key}`}
                maxLength={500}
                value={zone.findingsAfter}
                onChange={(e) =>
                  updateZone(zone.key, "findingsAfter", e.target.value)
                }
              />
            </Field>
          </div>
          <div className="action-row">
            <button
              className="btn btn-secondary btn-small"
              type="button"
              disabled={index === 0}
              aria-label={`Monter la zone ${index + 1}`}
              onClick={() => move(index, -1)}
            >
              Monter
            </button>
            <button
              className="btn btn-secondary btn-small"
              type="button"
              disabled={index === zones.length - 1}
              aria-label={`Descendre la zone ${index + 1}`}
              onClick={() => move(index, 1)}
            >
              Descendre
            </button>
            <button
              className="btn btn-secondary btn-small"
              type="button"
              disabled={zones.length === 1}
              aria-label={`Retirer la zone ${index + 1}`}
              onClick={() => setZones(zones.filter((z) => z.key !== zone.key))}
            >
              Retirer
            </button>
          </div>
        </fieldset>
      ))}
      <button
        className="btn btn-secondary"
        type="button"
        disabled={zones.length >= 20}
        onClick={() => {
          setZones([...zones, newZone(nextKey)]);
          setNextKey(nextKey + 1);
        }}
      >
        Ajouter une zone
      </button>
      {study ? (
        <fieldset className="zone-card">
          <legend>Check-list de fidélité au protocole</legend>
          {study.catalogVersion ? null : (
            <p className="notice notice-danger">
              Aucun catalogue des territoires n’est actif : la séance ne pourra pas être
              enregistrée tant que l’équipe de recherche n’en a pas activé un.
            </p>
          )}
          {FIDELITY_CHECKLIST.map((item) => (
            <fieldset key={item.id} className="choice-row">
              <legend>
                {item.label}
                {item.core ? " (essentiel)" : ""}
              </legend>
              {(["oui", "non"] as const).map((v) => (
                <label key={v} className="choice-inline">
                  <input
                    type="radio"
                    name={`fidelity-${item.id}`}
                    checked={session.fidelity[item.id] === v}
                    onChange={() =>
                      setSession({
                        ...session,
                        fidelity: { ...session.fidelity, [item.id]: v },
                      })
                    }
                  />{" "}
                  {v === "oui" ? "Oui" : "Non"}
                </label>
              ))}
            </fieldset>
          ))}
          <p className="field-help" role="status">
            Éléments essentiels réalisés :{" "}
            {Math.round(coreAdherence(session.fidelity) * 100)} %
            {study.catalogVersion ? ` · Catalogue ${study.catalogVersion}` : ""}
          </p>
        </fieldset>
      ) : null}
      <div className="form-grid registry-following">
        <Field id="deviations" label="Adaptations du protocole et raisons">
          <textarea
            id="deviations"
            maxLength={1000}
            value={session.deviations}
            onChange={(e) =>
              setSession({ ...session, deviations: e.target.value })
            }
          />
        </Field>
        <Field
          id="immediateResponse"
          label="Ressenti immédiat rapporté au praticien"
        >
          <textarea
            id="immediateResponse"
            maxLength={1000}
            value={session.immediateResponse}
            onChange={(e) =>
              setSession({ ...session, immediateResponse: e.target.value })
            }
          />
        </Field>
      </div>
      <Field
        id="concurrentCareChanges"
        label="Changements des autres traitements depuis la séance précédente"
      >
        <textarea
          id="concurrentCareChanges"
          maxLength={1000}
          value={session.concurrentCareChanges}
          onChange={(e) =>
            setSession({ ...session, concurrentCareChanges: e.target.value })
          }
        />
      </Field>
    </fieldset>
  );
}
