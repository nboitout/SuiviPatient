import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { jobsNow, runTick } from "@/lib/jobs";

// Point d'entrée des tâches planifiées, appelable par tout planificateur
// (cron de l'hébergeur, Vercel Schedules…). Authentification par secret
// partagé ; route désactivée si JOBS_SECRET n'est pas défini.

function authorised(header: string | null, secret: string) {
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(req: NextRequest) {
  const secret = process.env.JOBS_SECRET;
  if (!secret) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!authorised(req.headers.get("authorization"), secret))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await runTick(jobsNow());
  return NextResponse.json(result);
}
