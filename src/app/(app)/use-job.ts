"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { JobState } from "@/lib/jobs";

/** What an action that starts background work answers: the job to follow, or why it could not start. */
export type Started = { job?: number; error?: string };

type Outcome<R> = (Partial<R> & { error?: string; at?: number }) | undefined;

/** One question about a job may take this long before it is given up and asked again. */
const ANSWER_WITHIN = 15_000;
/** A press that has had no answer for this long is looked into: the work may be running all the same. */
const LOOK_AFTER = 4_000;
/** With no answer and no such work running after this long, the press is taken to be over. */
const GIVE_UP_AFTER = 25_000;

async function ask<T>(url: string): Promise<{ signedOut: true } | { body: T; status: number }> {
  const response = await fetch(url, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(ANSWER_WITHIN) });
  // Sent to the login page, or refused: the session has ended.
  if (response.status === 401 || response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) return { signedOut: true };
  if (!response.ok && response.status !== 404) throw new Error(`status ${response.status}`);
  return { body: (await response.json()) as T, status: response.status };
}

/**
 * Starts long work with a form and follows it until it is done. Used like useActionState: it gives the work's
 * result (or its error), the form's action, and whether the work is still going. The work itself runs on the
 * server whether or not this page stays open.
 *
 * `resume` is a job of this kind already running, as the page's own data says: the hook follows it, also when it
 * was started by another part of the page. `subject` names what the work is about ("pdf:12", "cover:12").
 *
 * Nothing is taken on trust from a single request. The job is followed with plain requests that each have a time
 * limit, and a press that gets no answer is looked into by asking the server what is running for the subject, so
 * the page cannot be left counting the seconds of work that has finished.
 */
export function useJob<R extends object>(start: (formData: FormData) => Promise<Started>, resume: number | null = null, subject?: string) {
  const router = useRouter();
  const [job, setJob] = useState<number | null>(resume);
  const [result, setResult] = useState<Outcome<R>>(undefined);
  /** When the button was pressed, while its answer is awaited. */
  const [starting, setStarting] = useState<number | null>(null);

  // A job the page's data newly reports (started elsewhere on the page, or in another window) is followed too.
  const [seenResume, setSeenResume] = useState(resume);
  if (resume !== seenResume) {
    setSeenResume(resume);
    if (resume !== null && job === null) setJob(resume);
  }

  const action = (formData: FormData) => {
    const pressed = Date.now();
    setResult(undefined);
    setStarting(pressed);
    // Not awaited by the form: the button is free again as soon as the server has answered.
    void (async () => {
      const over = () => setStarting((current) => (current === pressed ? null : current));
      try {
        const started = await start(formData);
        if (started.job) setJob(started.job);
        else setResult({ error: started.error ?? "It could not be started.", at: Date.now() } as Outcome<R>);
      } catch {
        setResult({ error: "It could not be started: the server did not answer. Check the connection and try again.", at: Date.now() } as Outcome<R>);
      } finally {
        over();
      }
    })();
  };

  // The press has had no answer for a while: is the work running all the same?
  useEffect(() => {
    if (starting === null || job !== null || !subject) return;
    let live = true;
    let timer = 0;
    const look = async () => {
      try {
        const answer = await ask<{ job: number | null }>(`/jobs/active?key=${encodeURIComponent(subject)}`);
        if (!live) return;
        if (!("signedOut" in answer) && answer.body.job) {
          setJob(answer.body.job);
          setStarting(null);
          return;
        }
      } catch {
        // Asked again below.
      }
      if (!live) return;
      if (Date.now() - starting > GIVE_UP_AFTER) {
        // Nothing is running: whatever the press did is done. The page reads its data again and shows what there is.
        setStarting(null);
        setResult({ at: Date.now() } as Outcome<R>);
        router.refresh();
      } else timer = window.setTimeout(look, 3000);
    };
    timer = window.setTimeout(look, LOOK_AFTER);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [starting, job, subject, router]);

  useEffect(() => {
    if (job === null) return;
    let live = true;
    let timer = 0;
    let failures = 0;
    const finish = (outcome: Outcome<R>) => {
      setJob(null);
      setResult(outcome);
    };
    const follow = async () => {
      try {
        const answer = await ask<{ job: JobState | null }>(`/jobs/${job}`);
        if (!live) return;
        if ("signedOut" in answer) {
          finish({ error: "You have been signed out. The work goes on without this page: sign in again and open this page to see the result.", at: Date.now() } as Outcome<R>);
          return;
        }
        const state = answer.body.job;
        failures = 0;
        if (!state) {
          finish({ error: "This work is no longer known to the server. Start it again.", at: Date.now() } as Outcome<R>);
          return;
        }
        if (state.status === "running") {
          timer = window.setTimeout(follow, 1500);
          return;
        }
        finish(state.status === "done" ? ({ ...(state.result as R), at: Date.now() } as Outcome<R>) : ({ error: state.error ?? "It failed.", at: Date.now() } as Outcome<R>));
        // The page's own data (the edition, its warnings, the list of editions) is read again.
        router.refresh();
      } catch {
        // The connection dropped, the server was slow to answer or was restarting. The work goes on regardless;
        // asking is tried again.
        if (!live) return;
        if (++failures > 40) finish({ error: "The page lost touch with the server. The work may still have finished: reload the page to see.", at: Date.now() } as Outcome<R>);
        else timer = window.setTimeout(follow, 3000);
      }
    };
    timer = window.setTimeout(follow, 700);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [job, router]);

  return [result, action, starting !== null || job !== null] as const;
}
