import type { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { activeJob } from "@/lib/jobs";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * The job running now for a subject ("pdf:12", "cover:12"), if any. A page asks this when it has pressed a button
 * that starts such work and has not heard back: the work may well be running, and the page then follows it.
 */
export async function GET(request: NextRequest) {
  if (!(await currentUser())) return json({ signedOut: true }, 401);
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!/^[a-z]{2,20}:[A-Za-z0-9:,_-]{1,120}$/.test(key)) return json({ job: null }, 400);
  return json({ job: await activeJob(key) });
}
