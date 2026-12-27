// Corrections tracées des données d'étude (séances, zones, inclusion,
// événements indésirables). Une seule transaction écrit la modification,
// une ligne DataCorrection par champ modifié et l'entrée du journal d'audit.
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./db";
import {
  CORRECTABLE,
  CORRECTION_KINDS,
  correctableFields,
  type CorrectableField,
  type CorrectionKind,
  type CorrectionObject,
} from "./correction-fields";
import {
  choice,
  dateOnly,
  fail,
  integer,
  object,
  readJson,
  RegistryValidationError,
  text,
} from "./registry";
import { assertStudyWritable } from "./registry-records";
import { assertAdverseEventConsistent, notifyVigilance } from "./adverse-events";

export * from "./correction-fields";

export interface CorrectionInput {
  objectType: CorrectionObject;
  objectId: string;
  kind: CorrectionKind;
  reason: string;
  // Valeurs soumises (chaînes), pour tout ou partie des champs corrigeables.
  values: Record<string, string>;
}

export function parseCorrection(form: FormData): CorrectionInput {
  const raw = object(readJson(form.get("correction"), "Correction"));
  const objectType = choice(raw.objectType, CORRECTABLE, "Donnée corrigée") as CorrectionObject;
  const kind = choice(raw.kind, CORRECTION_KINDS, "Nature de la modification") as CorrectionKind;
  if (!(CORRECTABLE[objectType].kinds as CorrectionKind[]).includes(kind))
    fail("Nature de la modification");
  const fields = correctableFields(objectType);
  const values: Record<string, string> = {};
  for (const [field, value] of Object.entries(object(raw.values))) {
    if (!Object.hasOwn(fields, field))
      throw new RegistryValidationError(`Le champ « ${field} » ne se corrige pas.`);
    if (typeof value !== "string" || value.length > 80) fail(fields[field].label);
    values[field] = value.trim();
  }
  return {
    objectType,
    objectId: text(raw.objectId, "Donnée corrigée", 64, true)!,
    kind,
    reason: text(raw.reason, "Motif de la modification", 500, true)!,
    values,
  };
}

// Forme canonique d'une valeur, celle qui est conservée dans DataCorrection.
export function canonical(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

type Typed = string | number | Date | null;

export function coerce(spec: CorrectableField, raw: string): Typed {
  if (raw === "") {
    if ("nullable" in spec && spec.nullable) return null;
    fail(spec.label);
  }
  switch (spec.kind) {
    case "choice":
      return choice(raw, spec.options, spec.label)!;
    case "territory":
      return text(raw, spec.label, 40, true)!;
    case "integer":
      return integer(raw, spec.label, spec.min, spec.max)!;
    case "number": {
      const n = Number(raw.replace(",", "."));
      if (!/^\d+([.,]\d+)?$/.test(raw) || !Number.isFinite(n) || n < spec.min || n > spec.max)
        fail(spec.label);
      return n;
    }
    case "date":
      return dateOnly(raw, spec.label);
  }
}

export interface FieldChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  value: Typed;
}

// Champs réellement modifiés par rapport aux valeurs enregistrées.
export function diffCorrection(
  objectType: CorrectionObject,
  current: Record<string, unknown>,
  values: Record<string, string>,
): FieldChange[] {
  const fields = correctableFields(objectType);
  return Object.entries(values).flatMap(([field, raw]) => {
    const value = coerce(fields[field], raw);
    const oldValue = canonical(current[field]);
    const newValue = canonical(value);
    return oldValue === newValue ? [] : [{ field, oldValue, newValue, value }];
  });
}

type Db = Prisma.TransactionClient | PrismaClient;

export interface CorrectableRecord {
  current: Record<string, string | number | Date | null>;
  // Zones : catalogue de la séance, seul admis pour changer de territoire.
  catalogVersionId?: string | null;
  // Événements : données nécessaires au contrôle de cohérence.
  adverseEvent?: { serious: boolean; seriousCriteria: string[] };
}

// Valeurs actuelles d'un objet corrigeable, limité à l'épisode donné.
export async function correctableRecord(
  db: Db,
  objectType: CorrectionObject,
  objectId: string,
  episodeId: string,
): Promise<CorrectableRecord | null> {
  switch (objectType) {
    case "TREATMENT_SESSION": {
      const s = await db.treatmentSession.findFirst({ where: { id: objectId, episodeId } });
      return s && { current: { durationMinutes: s.durationMinutes } };
    }
    case "SESSION_ZONE": {
      const z = await db.sessionZoneTreatment.findFirst({
        where: { id: objectId, session: { episodeId } },
        include: {
          territory: { select: { code: true } },
          session: { select: { catalogVersionId: true } },
        },
      });
      return (
        z && {
          current: {
            territory: z.territory?.code ?? null,
            protocolLevel: z.protocolLevel,
            zoneRole: z.zoneRole,
            forceBand: z.forceBand,
            forceNewtons: z.forceNewtons,
            durationSeconds: z.durationSeconds,
          },
          catalogVersionId: z.session.catalogVersionId,
        }
      );
    }
    case "STUDY_ENROLMENT": {
      const e = await db.studyEnrolment.findFirst({ where: { id: objectId, episodeId } });
      return (
        e && {
          current: {
            physicianConfirmation: e.physicianConfirmation,
            physicianConfirmedOn: e.physicianConfirmedOn,
          },
        }
      );
    }
    case "ADVERSE_EVENT": {
      const a = await db.adverseEvent.findFirst({ where: { id: objectId, episodeId } });
      return (
        a && {
          current: {
            onsetDate: a.onsetDate,
            severity: a.severity,
            relatedness: a.relatedness,
            actionTaken: a.actionTaken,
            outcome: a.outcome,
            resolvedOn: a.resolvedOn,
          },
          adverseEvent: {
            serious: a.serious,
            seriousCriteria: Array.isArray(a.seriousCriteria) ? a.seriousCriteria.map(String) : [],
          },
        }
      );
    }
  }
}

export async function applyCorrection(
  practitionerId: string,
  episodeId: string,
  input: CorrectionInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    const episode = await tx.episode.findFirst({ where: { id: episodeId, practitionerId } });
    if (!episode) throw new RegistryValidationError("Épisode indisponible ou accès refusé.");
    const enrolment = await assertStudyWritable(tx, episodeId, { correction: true });
    if (!enrolment)
      throw new RegistryValidationError("Les corrections tracées concernent les épisodes de l’étude.");
    const record = await correctableRecord(tx, input.objectType, input.objectId, episodeId);
    if (!record) throw new RegistryValidationError("Donnée introuvable dans cet épisode.");

    const changes = diffCorrection(input.objectType, record.current, input.values);
    if (changes.length === 0)
      throw new RegistryValidationError("Aucune valeur n’a été modifiée.");
    const data: Record<string, Typed> = Object.fromEntries(changes.map((c) => [c.field, c.value]));
    let notify = false;

    switch (input.objectType) {
      case "TREATMENT_SESSION":
        await tx.treatmentSession.update({
          where: { id: input.objectId },
          data: data as Prisma.TreatmentSessionUpdateInput,
        });
        break;
      case "SESSION_ZONE": {
        const { territory: code, ...rest } = data;
        const update = { ...rest } as Prisma.SessionZoneTreatmentUncheckedUpdateInput;
        if (code !== undefined) {
          const territory = record.catalogVersionId
            ? await tx.territory.findFirst({
                where: { catalogVersionId: record.catalogVersionId, code: String(code) },
              })
            : null;
          if (!territory)
            throw new RegistryValidationError(
              "Territoire absent du catalogue utilisé pour cette séance.",
            );
          update.territoryId = territory.id;
          update.site = territory.site;
          update.zoneLabel = territory.label;
        }
        await tx.sessionZoneTreatment.update({ where: { id: input.objectId }, data: update });
        break;
      }
      case "STUDY_ENROLMENT":
        await tx.studyEnrolment.update({
          where: { id: input.objectId },
          data: data as Prisma.StudyEnrolmentUpdateInput,
        });
        break;
      case "ADVERSE_EVENT": {
        const merged = { ...record.current, ...data };
        assertAdverseEventConsistent({
          onsetDate: merged.onsetDate as Date,
          resolvedOn: (merged.resolvedOn as Date | null) ?? null,
          outcome: String(merged.outcome),
          ...record.adverseEvent!,
        });
        if ((merged.onsetDate as Date) < new Date(episode.startedAt.toISOString().slice(0, 10)))
          throw new RegistryValidationError("L’événement ne peut pas précéder le début de l’épisode.");
        // Un événement grave modifié repasse en attente de prise en compte.
        notify = record.adverseEvent!.serious;
        await tx.adverseEvent.update({
          where: { id: input.objectId },
          data: {
            ...(data as Prisma.AdverseEventUncheckedUpdateInput),
            ...(notify ? { vigilanceAcknowledgedAt: null, vigilanceAcknowledgedById: null } : {}),
          },
        });
        break;
      }
    }

    await tx.dataCorrection.createMany({
      data: changes.map((c) => ({
        episodeId,
        objectType: input.objectType,
        objectId: input.objectId,
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
        kind: input.kind,
        reason: input.reason,
        userId: practitionerId,
      })),
    });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: input.kind === "FOLLOW_UP" ? "UPDATE_STUDY_DATA" : "CORRECT_STUDY_DATA",
        objectType: input.objectType,
        objectId: input.objectId,
        detail: changes.map((c) => c.field).join(","),
      },
    });
    return { changes: changes.length, notify, subjectRef: enrolment.subjectRef };
  });
  if (result.notify) await notifyVigilance(result.subjectRef, "update");
  return result;
}
