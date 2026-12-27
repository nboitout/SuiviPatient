// Retrait d'un patient de l'étude : le recueil s'arrête (questionnaires et
// rappels à venir annulés), le motif et le devenir des données sont consignés.
import { prisma } from "../db";
import { choice, RegistryValidationError } from "../registry";
import { assertStudyWritable } from "../registry-records";
import { DATA_RETENTION, WITHDRAWAL_REASONS } from "./pelvis-rop";

export interface WithdrawalInput {
  reason: keyof typeof WITHDRAWAL_REASONS;
  dataRetention: keyof typeof DATA_RETENTION;
}

export function parseWithdrawal(form: FormData): WithdrawalInput {
  if (form.get("confirm") !== "on")
    throw new RegistryValidationError("Cochez la confirmation du retrait.");
  return {
    reason: choice(form.get("reason"), WITHDRAWAL_REASONS, "Motif du retrait") as WithdrawalInput["reason"],
    dataRetention: choice(
      form.get("dataRetention"),
      DATA_RETENTION,
      "Devenir des données",
    ) as WithdrawalInput["dataRetention"],
  };
}

export async function withdrawFromStudy(
  practitionerId: string,
  episodeId: string,
  input: WithdrawalInput,
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const episode = await tx.episode.findFirst({ where: { id: episodeId, practitionerId } });
    if (!episode) throw new RegistryValidationError("Épisode indisponible ou accès refusé.");
    const enrolment = await assertStudyWritable(tx, episodeId);
    if (!enrolment) throw new RegistryValidationError("Ce patient n’est pas inclus dans l’étude.");
    if (enrolment.status !== "ENROLLED")
      throw new RegistryValidationError("Seul un patient en cours de suivi peut être retiré de l’étude.");

    await tx.studyEnrolment.update({
      where: { id: enrolment.id },
      data: {
        status: "WITHDRAWN",
        withdrawnAt: now,
        withdrawalReason: input.reason,
        dataRetention: input.dataRetention,
      },
    });
    const tasks = await tx.formTask.updateMany({
      where: { episodeId, status: { in: ["SCHEDULED", "OPEN"] } },
      data: { status: "CANCELLED" },
    });
    await tx.reminderTask.updateMany({
      where: { episodeId, status: "SCHEDULED" },
      data: { status: "CANCELLED" },
    });
    // Opposition à l'utilisation des données : les accords de participation et
    // d'usage collectif sont retirés ; le sujet sort de l'export de recherche
    // et des indicateurs du réseau.
    if (input.dataRetention === "ERASE")
      await tx.consentRecord.updateMany({
        where: {
          episodeId,
          type: { in: ["STUDY_PARTICIPATION", "AGGREGATED_RESEARCH"] },
          withdrawnAt: null,
        },
        data: { withdrawnAt: now },
      });
    await tx.episode.update({ where: { id: episodeId }, data: { status: "COMPLETED" } });
    await tx.auditLog.create({
      data: {
        userId: practitionerId,
        action: "WITHDRAW_STUDY",
        objectType: "StudyEnrolment",
        objectId: enrolment.id,
        detail: `${input.reason};${input.dataRetention};${tasks.count} questionnaire(s) annulé(s)`,
      },
    });
    return { subjectRef: enrolment.subjectRef, cancelledTasks: tasks.count };
  });
}
