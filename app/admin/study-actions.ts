"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import {
  choice,
  dateOnly,
  integer,
  RegistryValidationError,
  text,
} from "@/lib/registry";
import { ensureStudy } from "@/lib/studies/records";
import { buildStudyExport, loadExportData } from "@/lib/studies/export";
import { blockingInstruments } from "@/lib/studies/readiness";

export interface AdminStudyState {
  error?: string;
  ok?: boolean;
}

function message(error: unknown): AdminStudyState {
  if (error instanceof RegistryValidationError) return { error: error.message };
  throw error;
}

export async function updateStudyAction(
  _previous: AdminStudyState,
  form: FormData,
): Promise<AdminStudyState> {
  const admin = await requireAdmin();
  try {
    const study = await ensureStudy();
    if (study.status === "LOCKED")
      throw new RegistryValidationError("L’étude est verrouillée : elle ne peut plus être modifiée.");
    const status = choice(form.get("status"), { DRAFT: 1, RECRUITING: 1 }, "Statut") as
      | "DRAFT"
      | "RECRUITING";
    const targetN = integer(form.get("targetN") || null, "Effectif cible", 1, 100000, false);
    const registrationRef = text(form.get("registrationRef"), "Enregistrement", 120, false);
    if (status === "RECRUITING" && process.env.NODE_ENV === "production") {
      const blocked = blockingInstruments();
      if (blocked.length > 0)
        throw new RegistryValidationError(
          `Inclusions impossibles : instruments non prêts (${blocked.map((b) => b.name).join(", ")}).`,
        );
    }
    await prisma.$transaction(async (tx) => {
      await tx.study.update({
        where: { id: study.id },
        data: { status, targetN, registrationRef },
      });
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: "UPDATE_STUDY",
          objectType: "Study",
          objectId: study.id,
          detail: `${status}${targetN ? ` N=${targetN}` : ""}${registrationRef ? ` ${registrationRef}` : ""}`,
        },
      });
    });
  } catch (error) {
    return message(error);
  }
  revalidatePath("/admin/etudes");
  return { ok: true };
}

export async function addInvestigatorAction(
  _previous: AdminStudyState,
  form: FormData,
): Promise<AdminStudyState> {
  const admin = await requireAdmin();
  try {
    const study = await ensureStudy();
    const practitionerId = text(form.get("practitionerId"), "Praticien", 64, true)!;
    const trainedOn = dateOnly(form.get("trainedOn"), "Date de formation au protocole");
    await prisma.$transaction(async (tx) => {
      const practitioner = await tx.user.findUnique({
        where: { id: practitionerId, role: "PRACTITIONER" },
      });
      if (!practitioner) throw new RegistryValidationError("Praticien introuvable.");
      const inv = await tx.studyInvestigator.upsert({
        where: { studyId_practitionerId: { studyId: study.id, practitionerId } },
        create: { studyId: study.id, practitionerId, trainedOn },
        update: { trainedOn, active: true },
      });
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: "ADD_INVESTIGATOR",
          objectType: "StudyInvestigator",
          objectId: inv.id,
        },
      });
    });
  } catch (error) {
    return message(error);
  }
  revalidatePath("/admin/etudes");
  return { ok: true };
}

export async function setInvestigatorActiveAction(
  investigatorId: string,
  active: boolean,
): Promise<void> {
  const admin = await requireAdmin();
  await prisma.$transaction(async (tx) => {
    await tx.studyInvestigator.update({
      where: { id: investigatorId },
      data: { active },
    });
    await tx.auditLog.create({
      data: {
        userId: admin.id,
        action: active ? "ACTIVATE_INVESTIGATOR" : "DEACTIVATE_INVESTIGATOR",
        objectType: "StudyInvestigator",
        objectId: investigatorId,
      },
    });
  });
  revalidatePath("/admin/etudes");
}

// Active une version du catalogue des territoires ; la version active
// précédente est retirée (les séances déjà codées la conservent).
export async function activateCatalogAction(catalogVersionId: string): Promise<void> {
  const admin = await requireAdmin();
  await prisma.$transaction(async (tx) => {
    const catalog = await tx.territoryCatalogVersion.findUnique({
      where: { id: catalogVersionId },
      include: { _count: { select: { territories: true } } },
    });
    if (!catalog || catalog.status !== "DRAFT" || catalog._count.territories === 0)
      throw new Error("CATALOG_NOT_ACTIVATABLE");
    await tx.territoryCatalogVersion.updateMany({
      where: { status: "ACTIVE" },
      data: { status: "RETIRED" },
    });
    await tx.territoryCatalogVersion.update({
      where: { id: catalog.id },
      data: { status: "ACTIVE", activatedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        userId: admin.id,
        action: "ACTIVATE_TERRITORY_CATALOG",
        objectType: "TerritoryCatalogVersion",
        objectId: catalog.id,
        detail: catalog.version,
      },
    });
  });
  revalidatePath("/admin/etudes/territoires");
}

// Prise en compte d'un événement indésirable grave par l'équipe de vigilance.
export async function acknowledgeAdverseEventAction(
  adverseEventId: string,
  _previous: AdminStudyState,
  form: FormData,
): Promise<AdminStudyState> {
  const admin = await requireAdmin();
  try {
    const notified = form.get("sponsorNotifiedOn");
    const sponsorNotifiedAt =
      notified && notified !== "" ? dateOnly(notified, "Date de notification du promoteur") : null;
    await prisma.$transaction(async (tx) => {
      const event = await tx.adverseEvent.findUnique({ where: { id: adverseEventId } });
      if (!event) throw new RegistryValidationError("Événement introuvable.");
      await tx.adverseEvent.update({
        where: { id: adverseEventId },
        data: {
          vigilanceAcknowledgedAt: event.vigilanceAcknowledgedAt ?? new Date(),
          vigilanceAcknowledgedById: event.vigilanceAcknowledgedById ?? admin.id,
          ...(sponsorNotifiedAt ? { sponsorNotifiedAt } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          userId: admin.id,
          action: "ACKNOWLEDGE_ADVERSE_EVENT",
          objectType: "AdverseEvent",
          objectId: adverseEventId,
          detail: sponsorNotifiedAt ? "promoteur notifié" : undefined,
        },
      });
    });
  } catch (error) {
    return message(error);
  }
  revalidatePath("/admin/etudes/vigilance");
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// Verrouillage : l'étude passe d'abord à LOCKED (toute écriture est alors
// refusée), puis l'instantané de l'export est calculé et son empreinte
// conservée sur l'étude et au journal d'audit. Irréversible dans l'application.
export async function lockStudyAction(
  _previous: AdminStudyState,
  form: FormData,
): Promise<AdminStudyState> {
  const admin = await requireAdmin();
  try {
    const study = await ensureStudy();
    if (study.status === "LOCKED")
      throw new RegistryValidationError("L’étude est déjà verrouillée.");
    if (text(form.get("confirm"), "Confirmation", 40, true) !== study.code)
      throw new RegistryValidationError(`Saisissez « ${study.code} » pour confirmer le verrouillage.`);
    const lockedAt = new Date();
    await prisma.study.update({
      where: { id: study.id },
      data: { status: "LOCKED", lockedAt, lockedById: admin.id },
    });
    const data = await loadExportData();
    const snapshot = buildStudyExport(data!, { calendarDates: false, generatedAt: lockedAt });
    await prisma.$transaction([
      prisma.study.update({
        where: { id: study.id },
        data: { lockManifestSha: snapshot.contentSha },
      }),
      prisma.auditLog.create({
        data: {
          userId: admin.id,
          action: "LOCK_STUDY",
          objectType: "Study",
          objectId: study.id,
          detail: [
            `content_sha256=${snapshot.contentSha}`,
            `sujets=${snapshot.counts.export}`,
            ...snapshot.files.map((f) => `${f.name}=${f.sha256}`),
          ].join("; "),
        },
      }),
    ]);
  } catch (error) {
    return message(error);
  }
  revalidatePath("/admin", "layout");
  revalidatePath("/donnees");
  return { ok: true };
}
