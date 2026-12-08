import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePractitioner } from "@/lib/auth";
import {
  canonical,
  CORRECTABLE,
  correctableRecord,
  type CorrectionKind,
  type CorrectionObject,
} from "@/lib/corrections";
import CorrectionForm, { type CorrectionFieldView } from "@/components/CorrectionForm";

// Correction tracée d'une donnée d'étude (séance, zone, inclusion,
// événement indésirable) : ?objet=TYPE&ref=ID.

export default async function CorrectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ objet?: string; ref?: string }>;
}) {
  const user = await requirePractitioner();
  const { id } = await params;
  const { objet, ref } = await searchParams;
  if (!objet || !ref || !Object.hasOwn(CORRECTABLE, objet)) notFound();
  const objectType = objet as CorrectionObject;

  const episode = await prisma.episode.findFirst({
    where: { id, practitionerId: user.id },
    include: { enrolment: { include: { study: { select: { status: true } } } } },
  });
  if (!episode?.enrolment) notFound();
  const record = await correctableRecord(prisma, objectType, ref, id);
  if (!record) notFound();

  const territories = record.catalogVersionId
    ? await prisma.territory.findMany({
        where: { catalogVersionId: record.catalogVersionId },
        orderBy: { code: "asc" },
        select: { code: true, label: true },
      })
    : [];
  const def = CORRECTABLE[objectType];
  const fields: CorrectionFieldView[] = Object.entries(def.fields)
    .filter(([, spec]) => spec.kind !== "territory" || record.catalogVersionId)
    .map(([key, spec]) => ({
      key,
      label: spec.label,
      kind: spec.kind,
      options:
        spec.kind === "choice"
          ? spec.options
          : spec.kind === "territory"
            ? Object.fromEntries(territories.map((t) => [t.code, `${t.code} · ${t.label}`]))
            : undefined,
      min: "min" in spec ? spec.min : undefined,
      max: "max" in spec ? spec.max : undefined,
      nullable: "nullable" in spec ? spec.nullable : undefined,
      value: canonical(record.current[key]) ?? "",
    }));
  const locked = episode.enrolment.study.status === "LOCKED";

  return (
    <>
      <p>
        <Link href={`/praticien/episode/${id}`}>← Revenir à l’épisode</Link>
      </p>
      <h1>
        {(def.kinds as CorrectionKind[]).includes("FOLLOW_UP")
          ? "Mettre à jour ou corriger"
          : "Corriger"}{" "}
        :{" "}
        {def.label.toLowerCase()}
      </h1>
      <p className="muted" style={{ maxWidth: 720 }}>
        Sujet {episode.enrolment.subjectRef}. Chaque modification est conservée avec
        l’ancienne valeur, le motif, la date et votre identité. Les réponses des
        patients ne se corrigent pas. Pour la date ou l’heure d’une séance, ou la
        check-list de fidélité, contactez l’équipe de recherche.
      </p>
      {locked ? (
        <p className="notice notice-info">L’étude est verrouillée : aucune modification possible.</p>
      ) : (
        <CorrectionForm
          episodeId={id}
          objectType={objectType}
          objectId={ref}
          kinds={def.kinds as CorrectionKind[]}
          fields={fields}
          today={new Date().toISOString().slice(0, 10)}
        />
      )}
    </>
  );
}
