import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePractitioner } from "@/lib/auth";
import AddTreatmentSessionForm from "@/components/AddTreatmentSessionForm";
import { GATEWAYS, type Gateway } from "@/lib/studies/catalogue";

export default async function NewSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePractitioner();
  const { id } = await params;
  const episode = await prisma.episode.findFirst({
    where: { id, practitionerId: user.id },
    include: {
      patient: { select: { code: true } },
      treatmentSessions: {
        select: { sessionIndex: true },
        orderBy: { sessionIndex: "desc" },
        take: 1,
      },
      enrolment: { include: { study: { select: { status: true } } } },
      responses: { where: { kind: "STUDY_T0" }, select: { id: true }, take: 1 },
    },
  });
  if (!episode || episode.status === "REVOKED") notFound();
  const enrolment = episode.enrolment;
  const catalog = enrolment
    ? await prisma.territoryCatalogVersion.findFirst({
        where: { status: "ACTIVE" },
        include: { territories: { orderBy: { code: "asc" } } },
      })
    : null;
  if (
    enrolment &&
    (enrolment.study.status === "LOCKED" ||
      enrolment.status !== "ENROLLED" ||
      enrolment.courseEndedOn)
  )
    return (
      <>
        <p>
          <Link href={`/praticien/episode/${id}`}>← Revenir à l’épisode</Link>
        </p>
        <h1>Ajouter une séance</h1>
        <p className="notice notice-info">
          {enrolment.status === "WITHDRAWN"
            ? "Ce patient est sorti de l’étude : aucune nouvelle séance ne peut être enregistrée dans cet épisode."
            : enrolment.study.status === "LOCKED"
              ? "L’étude est verrouillée : les données ne peuvent plus être modifiées."
              : "La cure de l’étude est terminée pour ce patient. Pour une séance hors étude, créez un nouvel épisode."}
        </p>
      </>
    );
  return (
    <>
      <p>
        <Link href={`/praticien/episode/${id}`}>← Revenir à l’épisode</Link>
      </p>
      <h1>Ajouter une séance</h1>
      <p className="muted patient-code">
        Patient {episode.patient.code} · Les questionnaires restent rattachés à
        cet épisode de soins.
      </p>
      <p className="muted">
        Vérifiez que votre{" "}
        <Link href="/praticien/compte">profil professionnel</Link> décrit bien
        votre situation à la date de cette séance.
      </p>
      <AddTreatmentSessionForm
        episodeId={id}
        nextIndex={(episode.treatmentSessions[0]?.sessionIndex ?? 0) + 1}
        today={new Date().toISOString().slice(0, 10)}
        protocolVersion={user.protocolVersion ?? "protocole-v1.0"}
        study={
          enrolment
            ? {
                subjectRef: enrolment.subjectRef,
                firstSession: !enrolment.firstSessionOn,
                baselineDone: episode.responses.length > 0,
                catalogVersion: catalog?.version ?? null,
                territories:
                  catalog?.territories.map((t) => ({
                    code: t.code,
                    site: t.site,
                    label: t.label,
                    gateway: t.gateway,
                    gatewayLabel: GATEWAYS[t.gateway as Gateway]?.label ?? t.gateway,
                    landmarks: t.landmarks,
                  })) ?? [],
              }
            : null
        }
      />
    </>
  );
}
