"use server";

import { revalidatePath } from "next/cache";
import { requirePractitioner } from "@/lib/auth";
import { RegistryValidationError } from "@/lib/registry";
import { parseScreening } from "@/lib/studies/enrolment";
import { acceptStudyProtocol, recordScreening } from "@/lib/studies/records";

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
