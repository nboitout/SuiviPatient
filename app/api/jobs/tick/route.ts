import { NextRequest, NextResponse } from "next/server";
import { jobsNow, runTick } from "@/lib/jobs";
import { tickAccess } from "@/lib/jobs-auth";

// Point d'entrée des tâches planifiées, appelable par tout planificateur
// (Vercel Schedules, cron de l'hébergeur…). Authentification par secret
// partagé (JOBS_SECRET ou CRON_SECRET) ; route désactivée sans secret.

export async function POST(req: NextRequest) {
  const access = tickAccess(req.headers.get("authorization"));
  if (access === "disabled") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (access === "denied") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await runTick(jobsNow());
  return NextResponse.json(result);
}
