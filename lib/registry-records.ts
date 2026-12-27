import { randomBytes } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { generateToken, hashToken } from "./tokens";
import {
  RegistryValidationError,
  trainingsAtDate,
  type ProfileInput,
  type SessionInput,
  type parseEpisode,
} from "./registry";
import type { EnrolmentInput } from "./studies/enrolment";
import { coreAdherence, PELVIS_ROP } from "./studies/pelvis-rop";
import {
  createEnrolment,
  planPostSession,
  requireInvestigator,
  startStudyTreatment,
} from "./studies/records";
import { civilDate, localDateTimeToInstant } from "./studies/time";

type EpisodeInput = ReturnType<typeof parseEpisode>;

const ROUTINE_LINK_DAYS = 45;

export function linkLifetimeDays(isStudy: boolean) {
  return isStudy ? PELVIS_ROP.linkLifetimeDays : ROUTINE_LINK_DAYS;
}

// Writes to an enrolled episode stop once the study is locked or the
// participant has withdrawn. After withdrawal, adverse-event follow-up and
// traced corrections of data already collected remain possible.
export async function assertStudyWritable(
  tx: Prisma.TransactionClient,
  episodeId: string,
  options: { adverseEvent?: boolean; correction?: boolean } = {},
) {
  const enrolment = await tx.studyEnrolment.findUnique({
    where: { episodeId },
    include: { study: { select: { status: true } } },
  });
  if (!enrolment) return null;
  if (enrolment.study.status === "LOCKED")
    throw new RegistryValidationError(
      "L’étude est verrouillée : les données de cet épisode ne peuvent plus être modifiées.",
    );
  if (enrolment.status === "WITHDRAWN" && !options.adverseEvent && !options.correction)
    throw new RegistryValidationError(
      "Le patient s’est retiré de l’étude : seul le suivi d’un événement indésirable reste possible.",
    );
  return enrolment;
}

async function requireWriter(
  tx: Prisma.TransactionClient,
  practitionerId: string,
) {
  const user = await tx.user.findUnique({ where: { id: practitionerId } });
  if (
    !user ||
    user.role !== "PRACTITIONER" ||
    user.certificationStatus !== "ACTIVE" ||
    !user.protocolAcceptedAt
  ) {
    throw new RegistryValidationError(
      "Un compte praticien actif et l’acceptation du protocole sont nécessaires.",
    );
  }
}

// Codage d'étude résolu contre le catalogue des territoires actif.
interface StudyCoding {
  catalogVersionId: string;
  territories: Map<string, { id: string; site: string; label: string }>;
}

async function studyCoding(
  tx: Prisma.TransactionClient,
  input: SessionInput,
): Promise<StudyCoding> {
  const catalog = await tx.territoryCatalogVersion.findFirst({
    where: { status: "ACTIVE" },
    include: { territories: true },
  });
  if (!catalog)
    throw new RegistryValidationError(
      "Aucun catalogue des territoires n’est actif : l’équipe de recherche doit en activer un avant les séances d’étude.",
    );
  const territories = new Map(catalog.territories.map((t) => [t.code, t]));
  input.zones.forEach((zone, i) => {
    if (!zone.territoryCode || !territories.has(zone.territoryCode))
      throw new RegistryValidationError(
        `Zone ${i + 1} : territoire absent du catalogue ${catalog.version}.`,
      );
  });
  if (!input.fidelity)
    throw new RegistryValidationError("Check-list de fidélité : réponses manquantes.");
  return { catalogVersionId: catalog.id, territories };
}

async function sessionData(
  tx: Prisma.TransactionClient,
  practitionerId: string,
  input: SessionInput,
  coding: StudyCoding | null = null,
) {
  const [profile, certification] = await Promise.all([
    tx.practitionerProfileVersion.findFirst({
      where: { practitionerId, effectiveFrom: { lte: input.performedAt } },
      orderBy: [
        { effectiveFrom: "desc" },
        { recordedAt: "desc" },
        { id: "desc" },
      ],
    }),
    tx.certificationEvent.findFirst({
      where: { practitionerId, effectiveFrom: { lte: input.performedAt } },
      orderBy: [
        { effectiveFrom: "desc" },
        { recordedAt: "desc" },
        { id: "desc" },
      ],
    }),
  ]);
  if (!profile)
    throw new RegistryValidationError(
      "Complétez d’abord votre profil professionnel avec une date d’effet au plus tard à la date de cette séance (Mon compte).",
    );
  const { zones, baselineMissingAck: _ack, fidelity, ...fields } = input;
  void _ack;
  if (
    zones.reduce((sum, zone) => sum + (zone.durationSeconds ?? 0), 0) >
    input.durationMinutes * 60
  ) {
    throw new RegistryValidationError(
      "La durée cumulée des zones dépasse celle de la séance.",
    );
  }
  const practitionerSnapshot: Prisma.InputJsonObject = {
    profileVersionId: profile.id,
    professionalBackground: profile.professionalBackground,
    practiceSetting: profile.practiceSetting,
    ropStartedYear: profile.ropStartedYear,
    experienceYears:
      input.performedAt.getUTCFullYear() - profile.ropStartedYear,
    monthlyCaseVolume: profile.monthlyCaseVolume,
    otherModalities: profile.otherModalities,
    trainings: trainingsAtDate(profile.trainings, input.performedAt).map(
      (t) => ({ ...t }),
    ),
    certificationStatus: certification?.status ?? null,
    effectiveFrom: profile.effectiveFrom.toISOString().slice(0, 10),
  };
  return {
    ...fields,
    ...(coding && fidelity
      ? {
          catalogVersionId: coding.catalogVersionId,
          fidelityVersion: PELVIS_ROP.fidelityVersion,
          fidelity,
          coreAdherence: coreAdherence(fidelity),
        }
      : {}),
    practitionerId,
    practitionerProfileVersionId: profile.id,
    certificationEventId: certification?.id ?? null,
    practitionerSnapshot,
    zones: {
      create: zones.map(({ territoryCode, ...zone }, i) => {
        // Le site et le libellé d'une zone codée suivent le catalogue.
        const territory = territoryCode ? coding?.territories.get(territoryCode) : undefined;
        return {
          ...zone,
          ...(territory
            ? { territoryId: territory.id, site: territory.site, zoneLabel: territory.label }
            : {}),
          sequence: i + 1,
        };
      }),
    },
  };
}

export async function createCareEpisode(
  practitionerId: string,
  input: EpisodeInput,
  enrolment: EnrolmentInput | null = null,
) {
  const token = generateToken();
  const now = new Date();
  const episode = await prisma.$transaction(async (tx) => {
    await requireWriter(tx, practitionerId);
    const study = enrolment
      ? await requireInvestigator(tx, practitionerId)
      : null;
    if (!enrolment && !input.session)
      throw new RegistryValidationError("Séance : valeur manquante ou invalide.");
    if (enrolment && input.session)
      throw new RegistryValidationError(
        "Un épisode d’étude est créé avant la première séance : elle sera saisie après le questionnaire initial.",
      );
    const patient = input.patientId
      ? await tx.patient.findFirst({
          where: { id: input.patientId, practitionerId },
        })
      : await tx.patient.create({
          data: {
            practitionerId,
            code: `ROP-${randomBytes(6).toString("hex").toUpperCase()}`,
            ageBand: input.ageBand,
            sex: input.sex,
          },
        });
    if (!patient)
      throw new RegistryValidationError("Patient introuvable ou accès refusé.");
    if (input.patientId) {
      await tx.patient.update({
        where: { id: patient.id },
        data: { ageBand: input.ageBand, sex: input.sex },
      });
    }
    const { session, contactEmail, ...context } = input;
    // Demographics on the episode are a baseline snapshot, not a live relation.
    const created = await tx.episode.create({
      data: {
        ...context,
        ageBand: input.ageBand,
        sex: input.sex,
        patientId: patient.id,
        practitionerId,
        tokenHash: hashToken(token),
        startedAt: session?.performedAt ?? civilDate(now),
        contextConsentConfirmedAt: now,
        linkExpiresAt: new Date(
          now.getTime() + linkLifetimeDays(Boolean(enrolment)) * 86400000,
        ),
        // Study episodes get the protocol schedule from createEnrolment.
        ...(enrolment
          ? {}
          : {
              formTasks: {
                create: {
                  kind: "T0" as const,
                  dueAt: now,
                  openFrom: now,
                  status: "OPEN" as const,
                },
              },
            }),
        ...(contactEmail
          ? {
              contact: {
                create: { email: contactEmail, contactConsent: false },
              },
            }
          : {}),
      },
    });
    if (session)
      await tx.treatmentSession.create({
        data: {
          ...(await sessionData(tx, practitionerId, session)),
          episodeId: created.id,
        },
      });
    if (enrolment && study)
      await createEnrolment(tx, {
        studyId: study.id,
        episodeId: created.id,
        practitionerId,
        input: enrolment,
        ageBand: input.ageBand,
        sex: input.sex,
        now,
      });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: "CREATE_EPISODE",
        objectType: "Episode",
        objectId: created.id,
      },
    });
    return { ...created, patientCode: patient.code };
  });
  return { episode, token };
}

export async function recordTreatmentSession(
  practitionerId: string,
  episodeId: string,
  input: SessionInput,
) {
  return prisma.$transaction(async (tx) => {
    await requireWriter(tx, practitionerId);
    const episode = await tx.episode.findFirst({
      where: { id: episodeId, practitionerId },
    });
    if (!episode || episode.status === "REVOKED")
      throw new RegistryValidationError(
        "Épisode indisponible ou accès refusé.",
      );
    if (
      input.performedAt < new Date(episode.startedAt.toISOString().slice(0, 10))
    )
      throw new RegistryValidationError(
        "La séance ne peut pas précéder le début de cet épisode.",
      );
    const enrolment = await assertStudyWritable(tx, episodeId);
    if (enrolment && !input.startTime)
      throw new RegistryValidationError(
        "Heure de début de séance : valeur manquante ou invalide.",
      );
    const coding = enrolment ? await studyCoding(tx, input) : null;
    // A supplied index with a database unique constraint prevents duplicate submissions.
    const session = await tx.treatmentSession.create({
      data: { ...(await sessionData(tx, practitionerId, input, coding)), episodeId },
    });
    if (enrolment && session.coreAdherence !== null && session.coreAdherence < 1)
      await tx.protocolDeviation.create({
        data: {
          enrolmentId: enrolment.id,
          code: "FIDELITY_CORE_INCOMPLETE",
          sessionId: session.id,
          detail: `séance ${session.sessionIndex}`,
        },
      });
    if (enrolment && !enrolment.firstSessionOn) {
      const day = input.performedAt.toISOString().slice(0, 10);
      await startStudyTreatment(tx, {
        episodeId,
        sessionId: session.id,
        performedAt: input.performedAt,
        sessionStart: input.startTime
          ? localDateTimeToInstant(day, input.startTime)
          : null,
        baselineMissingAcknowledged: input.baselineMissingAck,
        now: new Date(),
      });
    }
    if (enrolment) await planPostSession(tx, { episodeId, session, now: new Date() });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: "RECORD_TREATMENT_SESSION",
        objectType: "TreatmentSession",
        objectId: session.id,
      },
    });
    return { session, patientId: episode.patientId };
  });
}

export async function savePractitionerProfile(
  practitionerId: string,
  input: ProfileInput,
) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: practitionerId } });
    if (!user || user.role !== "PRACTITIONER")
      throw new RegistryValidationError("Profil réservé aux praticiens.");
    const profile = await tx.practitionerProfileVersion.create({
      data: {
        ...input,
        trainings: input.trainings.map((t) => ({ ...t })),
        practitionerId,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: "SAVE_PRACTITIONER_PROFILE",
        objectType: "PractitionerProfileVersion",
        objectId: profile.id,
      },
    });
    return profile;
  });
}

export async function reassignEpisodePatient(
  practitionerId: string,
  episodeId: string,
  patientId: string,
) {
  return prisma.$transaction(async (tx) => {
    await requireWriter(tx, practitionerId);
    const [episode, patient] = await Promise.all([
      tx.episode.findFirst({ where: { id: episodeId, practitionerId } }),
      tx.patient.findFirst({ where: { id: patientId, practitionerId } }),
    ]);
    if (!episode || !patient)
      throw new RegistryValidationError(
        "Patient ou épisode introuvable, ou accès refusé.",
      );
    if (episode.patientId === patientId) return episode.patientId;
    await tx.episode.update({ where: { id: episodeId }, data: { patientId } });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: "LINK_EPISODE_PATIENT",
        objectType: "Episode",
        objectId: episodeId,
        detail: JSON.stringify({
          previousPatientId: episode.patientId,
          patientId,
        }),
      },
    });
    return episode.patientId;
  });
}
