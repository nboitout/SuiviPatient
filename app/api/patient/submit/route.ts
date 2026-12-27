import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { findEpisodeByToken, currentOpenTask, scheduleFollowUps } from "@/lib/episodes";
import {
  keepVisibleAnswers,
  QUESTIONNAIRE_VERSION,
  validateAnswers,
  type Answers,
} from "@/lib/questionnaires";
import { evaluate } from "@/lib/alerts";
import { defaultPolicy } from "@/lib/instruments";
import { FormUnavailableError, resolveTaskForm, scoreAnswers } from "@/lib/studies/forms";
import { STUDY_CONSENT } from "@/lib/studies/consent-texts";
import { reanchorCycles } from "@/lib/studies/records";
import { daysSinceLastSession } from "@/lib/studies/time";
import type { ConsentType } from "@prisma/client";

// Soumission patient. Le jeton d'épisode fait office d'authentification.
// Aucune donnée de santé ne peut être enregistrée sans consentement (PAT-03).

export async function POST(req: NextRequest) {
  let body: {
    token?: string;
    taskId?: string;
    kind?: string;
    answers?: Answers;
    consents?: {
      outcomes: boolean;
      research: boolean;
      contact: boolean;
      study?: boolean;
      contactEmail?: string;
    };
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const { token, taskId, kind, answers, consents } = body;
  if (!token || !kind || !answers || typeof answers !== "object" || Array.isArray(answers)) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const episode = await findEpisodeByToken(token);
  if (!episode) {
    return NextResponse.json({ error: "Lien invalide ou expiré." }, { status: 404 });
  }
  const enrolment = episode.enrolment;
  if (enrolment && (enrolment.study.status === "LOCKED" || enrolment.status === "WITHDRAWN")) {
    return NextResponse.json(
      { error: "Le recueil de l'étude est terminé pour ce suivi. Merci de votre participation." },
      { status: 409 },
    );
  }

  const active = (type: ConsentType) =>
    episode.consents.some((c) => c.type === type && c.granted && !c.withdrawnAt);

  // Consentement au traitement obligatoire avant toute soumission
  if (!active("OUTCOMES_MONITORING") && consents?.outcomes !== true) {
    return NextResponse.json(
      { error: "Le consentement est requis pour enregistrer vos réponses." },
      { status: 403 },
    );
  }
  // Épisode d'étude : consentement de participation propre à l'étude
  if (enrolment && !active("STUDY_PARTICIPATION") && consents?.study !== true) {
    return NextResponse.json(
      {
        error:
          "Votre accord pour participer à l'étude est nécessaire. Si vous ne souhaitez pas participer, prévenez votre praticien.",
      },
      { status: 403 },
    );
  }

  // La tâche demandée doit être celle actuellement ouverte
  const completedTaskIds = episode.responses.map((r) => r.formTaskId);
  const task = currentOpenTask(episode.formTasks, completedTaskIds);
  if (!task || (taskId ? task.id !== taskId : task.kind !== kind)) {
    return NextResponse.json(
      { error: "Ce questionnaire n'est pas disponible actuellement." },
      { status: 409 },
    );
  }

  let form;
  try {
    form = resolveTaskForm(task, enrolment?.studyIndication ?? null, defaultPolicy());
  } catch (error) {
    if (error instanceof FormUnavailableError)
      return NextResponse.json(
        { error: "Ce questionnaire n'est pas encore disponible. Votre praticien a été informé." },
        { status: 409 },
      );
    throw error;
  }
  const validationErrors = validateAnswers(form, answers);
  if (validationErrors.length > 0) {
    return NextResponse.json(
      { error: "Certaines réponses sont manquantes ou invalides.", fields: validationErrors },
      { status: 422 },
    );
  }
  const kept: Answers = keepVisibleAnswers(form, answers);

  const userAgent = req.headers.get("user-agent")?.slice(0, 255) ?? null;
  const now = new Date();
  const sessions =
    task.kind === "D2"
      ? await prisma.treatmentSession.findMany({
          where: { episodeId: episode.id },
          select: { performedAt: true },
        })
      : [];
  const candidates = evaluate(task.kind, kept, {
    daysSinceSession: daysSinceLastSession(
      sessions.map((s) => s.performedAt),
      now,
    ),
  });

  const response = await prisma.$transaction(async (tx) => {
    // Consentements donnés lors de cette soumission
    if (consents) {
      const records: { type: ConsentType; granted: boolean; version: string }[] = [
        { type: "OUTCOMES_MONITORING", granted: consents.outcomes === true, version: QUESTIONNAIRE_VERSION },
        { type: "AGGREGATED_RESEARCH", granted: consents.research === true, version: QUESTIONNAIRE_VERSION },
        { type: "CONTACT_REMINDERS", granted: consents.contact === true, version: QUESTIONNAIRE_VERSION },
      ];
      if (enrolment && !active("STUDY_PARTICIPATION"))
        records.push({
          type: "STUDY_PARTICIPATION",
          granted: consents.study === true,
          version: STUDY_CONSENT.version,
        });
      await tx.consentRecord.createMany({
        data: records.map((r) => ({ episodeId: episode.id, ...r, userAgent })),
      });
      if (consents.contact) {
        const email = consents.contactEmail?.trim().slice(0, 254);
        await tx.patientContact.upsert({
          where: { episodeId: episode.id },
          create: { episodeId: episode.id, email: email || null, contactConsent: true },
          update: { ...(email ? { email } : {}), contactConsent: true },
        });
      }
    }

    const created = await tx.questionnaireResponse.create({
      data: {
        episodeId: episode.id,
        formTaskId: task.id,
        kind: task.kind,
        questionnaireVersion: form.version ?? QUESTIONNAIRE_VERSION,
        answers: JSON.stringify(kept),
      },
    });
    const scores = scoreAnswers(form, kept);
    if (scores.length > 0)
      await tx.instrumentScore.createMany({
        data: scores.map((s) => ({ ...s, responseId: created.id })),
      });
    await tx.formTask.update({ where: { id: task.id }, data: { status: "COMPLETED" } });

    // Moteur d'alertes (section 7)
    if (candidates.length > 0) {
      await tx.alert.createMany({
        data: candidates.map((c) => ({
          episodeId: episode.id,
          type: c.type,
          severity: c.severity,
          detail: c.detail,
        })),
      });
    }

    if (enrolment) {
      if (task.kind === "STUDY_T0") {
        await tx.studyEnrolment.update({
          where: { id: enrolment.id },
          data: { baselineSubmittedAt: now },
        });
        if (enrolment.firstSessionOn)
          await tx.protocolDeviation.create({
            data: { enrolmentId: enrolment.id, code: "BASELINE_AFTER_EXPOSURE" },
          });
      }
      if (task.kind === "DIARY" && task.diaryType === "CYCLE") {
        const start = kept["CYCLE_DIARY.period_start"];
        if (typeof start === "string")
          await reanchorCycles(tx, episode.id, task.occurrence, new Date(`${start}T00:00:00.000Z`), now);
      }
      if (task.kind === "STUDY_D180") {
        await tx.studyEnrolment.update({
          where: { id: enrolment.id },
          data: { status: "COMPLETED" },
        });
        await tx.episode.update({ where: { id: episode.id }, data: { status: "COMPLETED" } });
      }
    } else if (task.kind === "D21") {
      // J21 rempli → épisode de routine terminé
      await tx.episode.update({ where: { id: episode.id }, data: { status: "COMPLETED" } });
    }
    return created;
  });

  // Après T0 de routine : planification D2 / D21 + rappels si consentement contact
  if (task.kind === "T0" && !enrolment) {
    await scheduleFollowUps(episode.id, now);
  }

  const remaining = await prisma.formTask.findMany({ where: { episodeId: episode.id } });
  const hasMore = Boolean(currentOpenTask(remaining, [...completedTaskIds, task.id]));

  return NextResponse.json({
    ok: true,
    responseId: response.id,
    hasMore,
    safetyMessages: candidates.map((c) => c.patientMessage).filter((m, i, a) => a.indexOf(m) === i),
  });
}
