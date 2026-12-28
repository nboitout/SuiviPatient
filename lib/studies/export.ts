// Export de recherche PELVIS-ROP : tables longues pseudonymisées, manifeste
// (empreintes SHA-256) et dictionnaire des données.
//
// - Sujets exportés : accord de participation actif et pas d'opposition à
//   l'utilisation des données (retrait « ERASE »).
// - Pseudonymisation : identifiant de recherche du sujet, investigateur
//   pseudonymisé, jours d'étude à la place des dates calendaires.
// - Texte libre exclu : descriptions, motifs, observations, réponses ouvertes.
import { createHash } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { INSTRUMENTS } from "../instruments";
import { FORMS, QUESTIONNAIRE_VERSION, type FieldDef } from "../questionnaires";
import { CORRECTABLE, type CorrectionObject } from "../correction-fields";
import { POST_SESSION_FORM, resolveTaskForm } from "./forms";
import {
  eligibilityItems,
  FIDELITY_CHECKLIST,
  PELVIS_ROP,
  STUDY_INDICATIONS,
  type StudyIndication,
} from "./pelvis-rop";
import { civilDate, dayDiff } from "./time";
import {
  dictionaryCsv,
  EXPORT_VERSION,
  exportFile,
  contentSha,
  manifestCsv,
  TABLE_ORDER,
  TABLES,
  toCsv,
  type ExportFile,
  type Row,
  type TableName,
} from "./export-tables";

const enrolmentInclude = {
  deviations: true,
  episode: {
    select: {
      practitionerId: true,
      ageBand: true,
      sex: true,
      consents: true,
      treatmentSessions: {
        include: {
          catalogVersion: { select: { version: true } },
          zones: { include: { territory: { include: { targets: true } } } },
        },
      },
      formTasks: { include: { response: { include: { scores: true } } } },
      adverseEvents: true,
      dataCorrections: true,
    },
  },
} satisfies Prisma.StudyEnrolmentInclude;

export type ExportEnrolment = Prisma.StudyEnrolmentGetPayload<{ include: typeof enrolmentInclude }>;
type ScreeningEntry = Prisma.ScreeningLogEntryGetPayload<object>;

export interface ExportData {
  study: {
    id: string;
    code: string;
    protocolVersion: string;
    status: string;
    targetN?: number | null;
  };
  enrolments: ExportEnrolment[];
  screening: ScreeningEntry[];
}

export async function loadExportData(): Promise<ExportData | null> {
  const study = await prisma.study.findUnique({ where: { code: PELVIS_ROP.code } });
  if (!study) return null;
  const [enrolments, screening] = await Promise.all([
    prisma.studyEnrolment.findMany({ where: { studyId: study.id }, include: enrolmentInclude }),
    prisma.screeningLogEntry.findMany({ where: { studyId: study.id } }),
  ]);
  return { study, enrolments, screening };
}

export type ExportDecision = "export" | "no_consent" | "erase";

export function exportDecision(e: Pick<ExportEnrolment, "dataRetention"> & {
  episode: { consents: { type: string; granted: boolean; withdrawnAt: Date | null }[] };
}): ExportDecision {
  if (e.dataRetention === "ERASE") return "erase";
  const consent = e.episode.consents.some(
    (c) => c.type === "STUDY_PARTICIPATION" && c.granted && !c.withdrawnAt,
  );
  return consent ? "export" : "no_consent";
}

export function investigatorRef(studyId: string, practitionerId: string) {
  return `INV-${createHash("sha256").update(`${studyId}:${practitionerId}`).digest("hex").slice(0, 8).toUpperCase()}`;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Valeur de réponse exportable : jamais de texte libre.
const CODE_LIKE = /^[\w.:+-]{1,64}$/;

function formFields(
  task: { kind: string; occurrence: number; diaryType: string | null; diaryDay: number | null },
  indication: string,
): Map<string, FieldDef> | null {
  try {
    const form = resolveTaskForm(task, indication, { allowPendingText: true });
    return new Map(form.fields.map((f) => [f.id, f]));
  } catch {
    return null;
  }
}

export interface ExportOptions {
  // Ajoute la date calendaire du jour 0 : uniquement sur autorisation.
  calendarDates: boolean;
  generatedAt: Date;
}

export interface StudyExport {
  files: ExportFile[];
  manifest: ExportFile;
  contentSha: string;
  counts: Record<ExportDecision, number>;
}

export function buildStudyExport(data: ExportData, options: ExportOptions): StudyExport {
  const { study } = data;
  const tables: Record<TableName, Row[]> = Object.fromEntries(
    TABLE_ORDER.map((name) => [name, [] as Row[]]),
  ) as Record<TableName, Row[]>;
  const counts: Record<ExportDecision, number> = { export: 0, no_consent: 0, erase: 0 };
  const exportedEnrolmentIds = new Map<string, string>();

  const enrolments = [...data.enrolments].sort((a, b) => byString(a.subjectRef, b.subjectRef));
  for (const e of enrolments) {
    const decision = exportDecision(e);
    counts[decision] += 1;
    if (decision !== "export") continue;
    exportedEnrolmentIds.set(e.id, e.subjectRef);

    const subject_ref = e.subjectRef;
    const indication = e.studyIndication;
    const targetRegion = Object.hasOwn(STUDY_INDICATIONS, indication)
      ? STUDY_INDICATIONS[indication as StudyIndication].targetRegion
      : null;
    const day0 = e.firstSessionOn ?? civilDate(e.enrolledAt);
    // Dates civiles (@db.Date) et instants : tout est ramené au jour civil de Paris.
    const civilDay = (d: Date | null | undefined) => (d ? dayDiff(day0, d) : null);
    const instantDay = (d: Date | null | undefined) => (d ? dayDiff(day0, civilDate(d)) : null);
    const isoToDay = (v: string | null) =>
      v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? dayDiff(day0, new Date(`${v}T00:00:00.000Z`)) : null;
    const episode = e.episode;
    const sessions = [...episode.treatmentSessions].sort((a, b) => a.sessionIndex - b.sessionIndex);
    const consent = episode.consents
      .filter((c) => c.type === "STUDY_PARTICIPATION" && c.granted && !c.withdrawnAt)
      .sort((a, b) => a.grantedAt.getTime() - b.grantedAt.getTime())[0];

    tables.subjects.push({
      subject_ref,
      investigator_ref: investigatorRef(study.id, episode.practitionerId),
      indication,
      target_region: targetRegion,
      protocol_version: e.protocolVersion,
      eligibility_version: e.eligibilityVersion,
      consent_version: consent?.version,
      age_band: episode.ageBand,
      sex: episode.sex,
      physician_confirmation: e.physicianConfirmation,
      physician_confirmed_day: civilDay(e.physicianConfirmedOn),
      enrolment_day: instantDay(e.enrolledAt),
      day0_basis: e.firstSessionOn ? "first_session" : "enrolment",
      first_session_date: options.calendarDates && e.firstSessionOn ? isoDay(e.firstSessionOn) : null,
      baseline_submitted_day: instantDay(e.baselineSubmittedAt),
      enrolment_status: e.status,
      course_end_day: civilDay(e.courseEndedOn),
      course_end_reason: e.courseEndReason,
      withdrawal_day: instantDay(e.withdrawnAt),
      withdrawal_reason: e.withdrawalReason,
      data_retention: e.dataRetention,
      cycle_length_days: e.cycleLengthDays,
      cycle_anchor_day: civilDay(e.cycleAnchor),
      sessions_count: sessions.length,
    });

    const answers = (e.eligibility ?? {}) as Record<string, string>;
    if (Object.hasOwn(STUDY_INDICATIONS, indication))
      for (const item of eligibilityItems(indication as StudyIndication))
        tables.eligibility.push({
          subject_ref,
          eligibility_version: e.eligibilityVersion,
          item_id: item.id,
          kind: item.kind,
          answer: answers[item.id],
        });

    const sessionIndex = new Map(sessions.map((s) => [s.id, s.sessionIndex]));
    const zoneKey = new Map<string, string>();
    for (const s of sessions) {
      tables.sessions.push({
        subject_ref,
        session_index: s.sessionIndex,
        study_day: civilDay(s.performedAt),
        start_time: s.startTime,
        duration_minutes: s.durationMinutes,
        protocol_version: s.protocolVersion,
        catalog_version: s.catalogVersion?.version,
        fidelity_version: s.fidelityVersion,
        core_adherence: s.coreAdherence,
      });
      for (const z of [...s.zones].sort((a, b) => a.sequence - b.sequence)) {
        zoneKey.set(z.id, `${s.sessionIndex}.${z.sequence}`);
        const target = z.territory?.targets.find((t) => t.targetRegion === targetRegion);
        tables.zones.push({
          subject_ref,
          session_index: s.sessionIndex,
          sequence: z.sequence,
          catalog_version: s.catalogVersion?.version,
          territory_code: z.territory?.code,
          gateway: z.territory?.gateway,
          segments: z.territory?.segments,
          target_region: targetRegion,
          gradient_degree: z.territory ? (target?.gradientDegree ?? 0) : null,
          protocol_level: z.protocolLevel,
          zone_role: z.zoneRole,
          force_band: z.forceBand,
          force_newtons: z.forceNewtons,
          duration_seconds: z.durationSeconds,
          side: z.side,
          intensity: z.intensity,
        });
      }
      const fidelity = (s.fidelity ?? null) as Record<string, string> | null;
      if (fidelity)
        for (const itemId of Object.keys(fidelity).sort(byString))
          tables.fidelity.push({
            subject_ref,
            session_index: s.sessionIndex,
            fidelity_version: s.fidelityVersion,
            item_id: itemId,
            core: FIDELITY_CHECKLIST.find((i) => i.id === itemId)?.core ?? null,
            answer: fidelity[itemId],
          });
    }

    const tasks = [...episode.formTasks].sort(
      (a, b) =>
        a.dueAt.getTime() - b.dueAt.getTime() ||
        byString(a.kind, b.kind) ||
        a.occurrence - b.occurrence,
    );
    for (const t of tasks) {
      const taskCols = {
        subject_ref,
        task_kind: t.kind,
        occurrence: t.occurrence,
        diary_type: t.diaryType,
        diary_day: t.diaryDay,
      };
      const response = t.response;
      const closesDay = instantDay(t.closesAt);
      tables.compliance.push({
        ...taskCols,
        due_day: instantDay(t.dueAt),
        open_day: instantDay(t.openFrom),
        last_day: closesDay == null ? null : closesDay - 1,
        status: t.status,
        submitted_day: instantDay(response?.submittedAt),
        in_window: response
          ? response.submittedAt >= t.openFrom && (!t.closesAt || response.submittedAt < t.closesAt)
          : null,
      });
      if (!response) continue;
      const submitted_day = instantDay(response.submittedAt);
      const fields = formFields(t, indication);
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(response.answers) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
      for (const itemId of Object.keys(parsed).sort(byString)) {
        const field = fields?.get(itemId);
        if (fields && !field) continue;
        if (field?.type === "text") continue;
        const raw = parsed[itemId];
        let value: string | number | null;
        if (Array.isArray(raw)) value = raw.map(String).filter((v) => CODE_LIKE.test(v)).join("|");
        else if (typeof raw === "number") value = raw;
        else if (typeof raw === "boolean") value = raw ? 1 : 0;
        else if (typeof raw === "string" && field?.type === "date")
          value = options.calendarDates ? raw : isoToDay(raw);
        else if (typeof raw === "string" && CODE_LIKE.test(raw)) value = raw;
        else continue;
        tables.item_responses.push({
          ...taskCols,
          form_version: response.questionnaireVersion,
          submitted_day,
          item_id: itemId,
          value,
        });
      }
      for (const s of [...response.scores].sort(
        (a, b) => byString(a.instrumentCode, b.instrumentCode) || byString(a.scale, b.scale),
      ))
        tables.scores.push({
          ...taskCols,
          submitted_day,
          instrument_code: s.instrumentCode,
          instrument_version: s.instrumentVersion,
          scoring_version: s.scoringVersion,
          scale: s.scale,
          value: s.value,
          missing_items: s.missingItems,
        });
    }

    const events = [...episode.adverseEvents].sort(
      (a, b) =>
        a.onsetDate.getTime() - b.onsetDate.getTime() ||
        a.recordedAt.getTime() - b.recordedAt.getTime() ||
        byString(a.id, b.id),
    );
    const aeIndex = new Map(events.map((a, i) => [a.id, i + 1]));
    events.forEach((a, i) =>
      tables.adverse_events.push({
        subject_ref,
        ae_index: i + 1,
        onset_day: civilDay(a.onsetDate),
        serious: a.serious,
        serious_criteria: Array.isArray(a.seriousCriteria) ? a.seriousCriteria.map(String).join("|") : "",
        severity: a.severity,
        relatedness: a.relatedness,
        action_taken: a.actionTaken,
        outcome: a.outcome,
        resolved_day: civilDay(a.resolvedOn),
        session_index: a.sessionId ? sessionIndex.get(a.sessionId) : null,
        from_alert: Boolean(a.alertId),
      }),
    );

    for (const d of [...e.deviations].sort(
      (a, b) => a.detectedAt.getTime() - b.detectedAt.getTime() || byString(a.code, b.code),
    ))
      tables.deviations.push({
        subject_ref,
        code: d.code,
        session_index: d.sessionId ? sessionIndex.get(d.sessionId) : null,
        detected_day: instantDay(d.detectedAt),
      });

    for (const corr of [...episode.dataCorrections].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || byString(a.field, b.field),
    )) {
      const spec = Object.hasOwn(CORRECTABLE, corr.objectType)
        ? (CORRECTABLE[corr.objectType as CorrectionObject].fields as Record<string, { kind: string }>)[corr.field]
        : undefined;
      const asValue = (v: string | null) =>
        spec?.kind === "date" && !options.calendarDates ? isoToDay(v) : v;
      tables.corrections.push({
        subject_ref,
        object_type: corr.objectType,
        object_key:
          corr.objectType === "TREATMENT_SESSION"
            ? sessionIndex.get(corr.objectId)
            : corr.objectType === "SESSION_ZONE"
              ? zoneKey.get(corr.objectId)
              : corr.objectType === "ADVERSE_EVENT"
                ? aeIndex.get(corr.objectId)
                : null,
        field: corr.field,
        old_value: asValue(corr.oldValue),
        new_value: asValue(corr.newValue),
        kind: corr.kind,
        correction_day: instantDay(corr.createdAt),
      });
    }
  }

  const screening = [...data.screening].sort(
    (a, b) =>
      a.screenedOn.getTime() - b.screenedOn.getTime() ||
      a.recordedAt.getTime() - b.recordedAt.getTime() ||
      byString(a.id, b.id),
  );
  for (const s of screening)
    tables.screening.push({
      investigator_ref: investigatorRef(study.id, s.practitionerId),
      screened_month: isoDay(s.screenedOn).slice(0, 7),
      indication: s.studyIndication,
      outcome: s.outcome,
      reason_code: s.reasonCode,
      age_band: s.ageBand,
      sex: s.sex,
      subject_ref: s.enrolmentId ? exportedEnrolmentIds.get(s.enrolmentId) : null,
    });

  tables.items = itemRows();

  const files = [
    ...TABLE_ORDER.map((name) =>
      exportFile(TABLES[name].file, toCsv(TABLES[name].columns, tables[name]), tables[name].length),
    ),
  ];
  const dictionary = dictionaryCsv();
  files.push(exportFile("dictionary.csv", dictionary, dictionary.trimEnd().split("\n").length - 1));
  const sha = contentSha(files);
  const manifestText = manifestCsv(
    {
      study_code: study.code,
      study_status: study.status,
      protocol_version: study.protocolVersion,
      export_version: EXPORT_VERSION,
      generated_at: options.generatedAt.toISOString(),
      calendar_dates: options.calendarDates,
      day0: "Première séance (jour 0) ; inclusion si aucune séance",
      subjects_exported: counts.export,
      subjects_excluded_no_consent: counts.no_consent,
      subjects_excluded_erase: counts.erase,
    },
    files,
  );
  return {
    files,
    manifest: exportFile("manifest.csv", manifestText, files.length),
    contentSha: sha,
    counts,
  };
}

// Items des instruments et des questionnaires de routine, sans libellés.
function itemRows(): Row[] {
  const fieldRow = (code: string, version: string, scoring: string | null, id: string, f: FieldDef): Row => ({
    instrument_code: code,
    instrument_version: version,
    scoring_version: scoring,
    item_id: id,
    type: f.type,
    min: f.min,
    max: f.max,
    values: f.options?.map((o) => o.value).join("|"),
  });
  const rows: Row[] = [];
  for (const code of Object.keys(INSTRUMENTS).sort(byString)) {
    const def = INSTRUMENTS[code];
    for (const f of def.items)
      if (f.type !== "text") rows.push(fieldRow(def.code, def.version, def.scoringVersion, `${def.code}.${f.id}`, f));
  }
  const forms = { ...FORMS, [POST_SESSION_FORM.kind]: POST_SESSION_FORM };
  for (const kind of Object.keys(forms).sort(byString))
    for (const f of forms[kind].fields)
      // Les items d'instruments (préfixés) sont déjà décrits plus haut.
      if (f.type !== "text" && !f.id.includes(".")) rows.push(fieldRow(kind, forms[kind].version ?? QUESTIONNAIRE_VERSION, null, f.id, f));
  return rows;
}

export function exportOptions(now = new Date()): ExportOptions {
  return { calendarDates: process.env.STUDY_EXPORT_CALENDAR_DATES === "1", generatedAt: now };
}
