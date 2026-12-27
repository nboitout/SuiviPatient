import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePractitioner } from "@/lib/auth";
import { ALERT_TYPE_LABELS } from "@/lib/alerts";
import AdverseEventForm from "@/components/AdverseEventForm";

// Qualification d'un événement indésirable (épisodes d'étude), depuis la
// fiche épisode ou depuis une alerte.

export default async function AdverseEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ alerte?: string }>;
}) {
  const user = await requirePractitioner();
  const { id } = await params;
  const { alerte } = await searchParams;
  const episode = await prisma.episode.findFirst({
    where: { id, practitionerId: user.id },
    include: {
      enrolment: { include: { study: { select: { status: true } } } },
      treatmentSessions: {
        select: { id: true, sessionIndex: true, performedAt: true },
        orderBy: { sessionIndex: "asc" },
      },
      alerts: {
        where: { id: alerte ?? "", adverseEvent: null, type: { not: "INCOMPLETE_STUDY_TIMEPOINT" } },
        select: { id: true, type: true, detail: true, createdAt: true },
      },
    },
  });
  if (!episode || !episode.enrolment) notFound();
  const alert = episode.alerts[0] ?? null;
  const locked = episode.enrolment.study.status === "LOCKED";
  return (
    <>
      <p>
        <Link href={`/praticien/episode/${id}`}>← Revenir à l’épisode</Link>
      </p>
      <h1>Déclarer un événement indésirable</h1>
      <p className="muted" style={{ maxWidth: 720 }}>
        Sujet {episode.enrolment.subjectRef}. Tout événement de santé défavorable
        survenant pendant l’étude est déclaré, qu’il paraisse lié ou non aux séances.
        En cas d’urgence, orientez d’abord le patient vers le 15 ou le 112.
      </p>
      {alert ? (
        <p className="notice notice-info">
          Qualification de l’alerte du{" "}
          {alert.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} :{" "}
          {ALERT_TYPE_LABELS[alert.type]}
          {alert.detail ? ` (${alert.detail})` : ""}.
        </p>
      ) : null}
      {locked ? (
        <p className="notice notice-info">L’étude est verrouillée.</p>
      ) : (
        <AdverseEventForm
          episodeId={id}
          alertId={alert?.id ?? null}
          sessions={episode.treatmentSessions.map((s) => ({
            id: s.id,
            label: `Séance ${s.sessionIndex} du ${s.performedAt.toLocaleDateString("fr-FR", { timeZone: "UTC" })}`,
          }))}
          today={new Date().toISOString().slice(0, 10)}
          minDate={episode.startedAt.toISOString().slice(0, 10)}
        />
      )}
    </>
  );
}
