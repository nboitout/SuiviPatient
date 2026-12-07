import { NextResponse } from "next/server";
import { requireDataManager } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { buildStudyExport, exportOptions, loadExportData } from "@/lib/studies/export";
import { createZip } from "@/lib/zip";

// Export de recherche ligne à ligne : réservé au gestionnaire de données,
// pseudonymisé, journalisé avec l'empreinte du contenu.

export async function GET() {
  let user;
  try {
    user = await requireDataManager();
  } catch {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }
  const data = await loadExportData();
  if (!data) return NextResponse.json({ error: "Étude introuvable." }, { status: 404 });

  const options = exportOptions();
  const result = buildStudyExport(data, options);
  const archive = createZip(
    [...result.files, result.manifest].map((f) => ({ name: f.name, content: f.content })),
    options.generatedAt,
  );
  await logAudit(user.id, "EXPORT_STUDY", {
    objectType: "Study",
    objectId: data.study.id,
    detail: `content_sha256=${result.contentSha}; manifest_sha256=${result.manifest.sha256}; sujets=${result.counts.export}; dates=${options.calendarDates ? "calendaires" : "jours"}`,
  });
  const stamp = options.generatedAt.toISOString().slice(0, 10).replaceAll("-", "");
  return new NextResponse(new Uint8Array(archive), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="pelvis-rop-export-${stamp}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
