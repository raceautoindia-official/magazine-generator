import type { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { recordDesignWait } from "@/lib/magazine/render";
import type { TimingStep } from "@/lib/timing";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * How long the pages took to appear on the Design tab, told by the tab once they are there, so that the wait is
 * part of the edition's processing time. Answers whether it was long enough to be recorded.
 *
 * A plain request, not a server action: a page's actions run one after the other, and this note must never stand
 * in the way of the one that follows it (painting the cover).
 */
export async function POST(request: NextRequest, context: RouteContext<"/editions/[id]/design/wait">) {
  const user = await currentUser();
  if (!user) return json({ recorded: false }, 401);
  // Only this app's own pages may send it.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return json({ recorded: false }, 403);
  const { id } = await context.params;
  if (!/^\d{1,9}$/.test(id)) return json({ recorded: false }, 404);

  let body: { waited?: unknown; steps?: unknown };
  try {
    body = (await request.json()) as { waited?: unknown; steps?: unknown };
  } catch {
    return json({ recorded: false }, 400);
  }
  const waited = typeof body.waited === "number" ? body.waited : NaN;
  const steps = Array.isArray(body.steps) ? body.steps : [];
  if (!Number.isFinite(waited) || waited < 0 || waited > 15 * 60_000 || steps.length > 40) return json({ recorded: false }, 400);
  const tidy = steps.flatMap<TimingStep>((step: { name?: unknown; ms?: unknown; by?: unknown; detail?: unknown }) =>
    typeof step?.name === "string" && typeof step.ms === "number" && step.ms >= 0 && step.ms <= waited + 1000 && (step.by === "app" || step.by === "claude" || step.by === "openai" || step.by === "site")
      ? [{ name: step.name.slice(0, 160), ms: Math.round(step.ms), by: step.by, ...(typeof step.detail === "string" ? { detail: step.detail.slice(0, 200) } : {}) }]
      : [],
  );
  try {
    return json({ recorded: await recordDesignWait(Number(id), Math.round(waited), tidy, user.email) });
  } catch (error) {
    console.error("design wait not recorded", error);
    return json({ recorded: false });
  }
}
