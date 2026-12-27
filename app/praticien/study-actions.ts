"use server";

import { revalidatePath } from "next/cache";
import { requirePractitioner } from "@/lib/auth";
import { RegistryValidationError } from "@/lib/registry";
import { parseScreening } from "@/lib/studies/enrolment";
import {
  acceptStudyProtocol,
  endStudyCourse,
  parseCourseEnd,
  recordScreening,
} from "@/lib/studies/records";
import { parseAdverseEvent, recordAdverseEvent } from "@/lib/adverse-events";
import { applyCorrection, parseCorrection } from "@/lib/corrections";
import { parseWithdrawal, withdrawFromStudy } from "@/lib/studies/withdrawal";

export interface StudyActionState {
  error?: string;
  ok?: boolean;
  // Incrémenté à chaque enregistrement pour réinitialiser le formulaire.
  saved?: number;
}

export async function acceptStudyProtocolAction(): Promise<void> {
  const user = await requirePractitioner();
  await acceptStudyProtocol(user.id);
  revalidatePath("/praticien/etude");
  revalidatePath("/praticien/nouveau");
}

export async function recordScreeningAction(
  previous: StudyActionState,
  form: FormData,
): Promise<StudyActionState> {
  const user = await requirePractitioner();
  try {
    await recordScreening(user.id, parseScreening(form));
  } catch (error) {
    if (error instanceof RegistryValidationError) return { error: error.message };
    throw error;
  }
  revalidatePath("/praticien/etude");
  return { ok: true, saved: (previous.saved ?? 0) + 1 };
}

export async function recordAdverseEventAction(
  episodeId: string,
  _previous: StudyActionState,
  form: FormData,
): Promise<StudyActionState> {
  const user = await requirePractitioner();
  try {
    await recordAdverseEvent(user.id, episodeId, parseAdverseEvent(form));
  } catch (error) {
    if (error instanceof RegistryValidationError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/praticien/episode/${episodeId}`);
  revalidatePath("/praticien/alertes");
  return { ok: true };
}

export async function correctStudyDataAction(
  episodeId: string,
  previous: StudyActionState,
  form: FormData,
): Promise<StudyActionState> {
  const user = await requirePractitioner();
  try {
    await applyCorrection(user.id, episodeId, parseCorrection(form));
  } catch (error) {
    if (error instanceof RegistryValidationError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/praticien/episode/${episodeId}`);
  revalidatePath("/admin", "layout");
  return { ok: true, saved: (previous.saved ?? 0) + 1 };
}

export async function withdrawFromStudyAction(
  episodeId: string,
  _previous: StudyActionState,
  form: FormData,
): Promise<StudyActionState> {
  const user = await requirePractitioner();
  try {
    await withdrawFromStudy(user.id, episodeId, parseWithdrawal(form));
  } catch (error) {
    if (error instanceof RegistryValidationError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/praticien/episode/${episodeId}`);
  revalidatePath("/praticien/etude");
  return { ok: true };
}

export async function endStudyCourseAction(
  episodeId: string,
  _previous: StudyActionState,
  form: FormData,
): Promise<StudyActionState> {
  const user = await requirePractitioner();
  try {
    await endStudyCourse(user.id, episodeId, parseCourseEnd(form));
  } catch (error) {
    if (error instanceof RegistryValidationError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/praticien/episode/${episodeId}`);
  revalidatePath("/praticien/etude");
  return { ok: true };
}
