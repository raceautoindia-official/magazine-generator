"use client";

import { useEffect, useRef, useState } from "react";
import { useJob } from "../../use-job";
import { Elapsed } from "../../elapsed";
import { changeCoverStyle, pickCover, keepRejectedAiCover } from "./actions";
import { UNSAVED_MESSAGE, useUnsaved } from "./unsaved";

const MODE_TEXT: Record<string, string> = {
  crop: "The photo is cropped to fill the page.",
  full: "The whole photo is shown across the page, with a blurred copy of itself above and below.",
  "ai-extend": "The photo was extended above and below by AI, so it fills the page. The photo itself is the original.",
  "ai-pending": "To be stretched with AI. That picture is not painted yet, so the photo is shown on a blurred copy of itself for now.",
  "ai-rejected": "The AI picture was painted, but the check found a fault in it, so the photo is shown on a blurred copy of itself. See below.",
};

/** What a run that brings the cover up to date answers. */
type Updated = { painted: boolean; note: string | null };

/** An A4 page at 96 dots to the inch, and the width it is shown at here. */
const PAGE = { width: 793.7, height: 1122.5 };
const SHOWN = 288;

type Style = "ai" | "blur" | "crop";
const STYLES: { key: Style; name: string; text: string }[] = [
  {
    key: "ai",
    name: "Stretched to the full page with AI",
    text: "AI paints more sky above and more ground below, so the wide photo becomes a tall cover. The photo itself stays the original. Used unless you choose otherwise.",
  },
  {
    key: "blur",
    name: "Whole photo, blurred above and below",
    text: "The photo across the page as it is, on a blurred, darkened copy of itself. No AI.",
  },
  {
    key: "crop",
    name: "Cropped to fill the page",
    text: "A tall slice of the photo around its subject. No AI, but a wide vehicle may lose its ends.",
  },
];
const styleOfMode = (mode: string | null): Style | null => (mode === "ai-extend" || mode === "ai-pending" || mode === "ai-rejected" ? "ai" : mode === "full" ? "blur" : mode === "crop" ? "crop" : null);

const button = "rounded border border-neutral-400 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50";

export type CoverChoice = { postId: number; title: string; image: string };

export function CoverPanel({
  id,
  hasCover,
  mode,
  style,
  canExtend,
  locked,
  pick,
  onCover,
  line,
  showLine,
  choices,
  stamp,
  coverJob,
  rejected,
}: {
  id: number;
  /** The edition has articles, so it has a cover. */
  hasCover: boolean;
  /** Changes whenever the cover would look different: the picture shown here is then built again. */
  stamp: string;
  /** The cover is being updated already (from this tab or the Design tab). */
  coverJob: number | null;
  /** The AI picture painted for this cover that Claude's check found faulty: the reason, and the picture when it was kept. */
  rejected: { reason: string; picture: string | null } | null;
  mode: string | null;
  /** The style a person chose; null while the default is in use. */
  style: Style | null;
  canExtend: boolean;
  /** A finished edition cannot be changed. */
  locked: boolean;
  /** Article picked by hand, or null when the cover photo is chosen automatically. */
  pick: number | null;
  /** Article whose photo is on the cover now. */
  onCover: number | null;
  line: string;
  /** A headline is printed on the cover. Off unless turned on here. */
  showLine: boolean;
  /** Included articles that have a photo, in page order. */
  choices: CoverChoice[];
}) {
  // Either button, or the Design tab, may have started the run that is going; both follow it.
  const [extended, extend, extending] = useJob<Updated>(changeCoverStyle, coverJob, `cover:${id}`);
  const [picked, choose, choosing] = useJob<Updated>(pickCover, coverJob, `cover:${id}`);
  const [kept, keep, keeping] = useJob<Updated>(keepRejectedAiCover, coverJob, `cover:${id}`);
  // The cover is chosen from the saved article list, so not while that list has unsaved changes.
  const unsaved = useUnsaved();
  const busy = extending || choosing || keeping;

  // The cover as it will print, built from what is saved. It is shown by itself once the cover is known (after the
  // pages were built, a cover was chosen or a PDF was made); before that, finding it means fetching and looking at
  // the edition's photos, which is only done when asked for.
  const figure = useRef<HTMLElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  const [asked, setAsked] = useState(false);
  const [shown, setShown] = useState<"loading" | "ready" | "failed">("loading");
  const [shownFor, setShownFor] = useState(stamp);
  if (stamp !== shownFor) {
    setShownFor(stamp);
    setShown("loading");
  }
  useEffect(() => {
    const element = figure.current;
    if (!element) return;
    const observer = new IntersectionObserver((entries) => setOnScreen(entries.some((entry) => entry.isIntersecting)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const preview = hasCover && !unsaved && (mode !== null || asked);
  const [everOnScreen, setEverOnScreen] = useState(false);
  if (onScreen && !everOnScreen) setEverOnScreen(true);

  const [selected, setSelected] = useState<number | null>(pick);
  const [text, setText] = useState(line);
  const [withLine, setWithLine] = useState(showLine);
  const [base, setBase] = useState(`${pick}|${line}|${showLine}`);
  // After the cover was changed, start again from what is stored.
  if (`${pick}|${line}|${showLine}` !== base) {
    setBase(`${pick}|${line}|${showLine}`);
    setSelected(pick);
    setText(line);
    setWithLine(showLine);
  }

  // The style in use: the person's choice, else what the last PDF used, else the default.
  const inUse: Style = style ?? styleOfMode(mode) ?? (canExtend ? "ai" : "blur");
  const [wanted, setWanted] = useState<Style>(inUse);
  const [styleBase, setStyleBase] = useState<Style>(inUse);
  if (inUse !== styleBase) {
    setStyleBase(inUse);
    setWanted(inUse);
  }

  // Words typed while the headline is off are kept for later, but change nothing on the cover.
  const changed = selected !== pick || withLine !== showLine || (withLine && text.trim() !== line.trim());
  const chosen = choices.find((choice) => choice.postId === selected) ?? null;
  const current = choices.find((choice) => choice.postId === onCover) ?? null;
  const error = extended?.error || picked?.error || kept?.error;
  const latest = [extended, picked, kept].filter((result) => result?.at !== undefined).sort((a, b) => (b?.at ?? 0) - (a?.at ?? 0))[0];

  return (
    <section className="rounded border border-neutral-300 bg-white p-5">
      <h2 className="text-lg font-bold">Cover</h2>
      <div className="mt-4 grid gap-8 lg:grid-cols-[auto_1fr]">
        <figure className="w-72" ref={figure} data-cover-figure>
          <figcaption className="mb-2 text-sm font-medium">The cover as it will print</figcaption>
          <div className="relative overflow-hidden border border-neutral-300 bg-neutral-100" style={{ width: SHOWN, height: Math.round((SHOWN * PAGE.height) / PAGE.width) }}>
            {preview && everOnScreen ? (
              <>
                <iframe
                  key={stamp}
                  src={`/editions/${id}/design/frame?part=cover&v=${encodeURIComponent(stamp)}`}
                  title="Cover of this edition"
                  tabIndex={-1}
                  data-cover-preview={shown}
                  onLoad={(event) => {
                    const doc = event.currentTarget.contentDocument;
                    setShown(doc?.querySelector(".page.cover") ? "ready" : "failed");
                  }}
                  className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
                  style={{ width: PAGE.width, height: PAGE.height, transform: `scale(${SHOWN / PAGE.width})`, visibility: shown === "ready" ? "visible" : "hidden" }}
                />
                {shown !== "ready" && !busy && (
                  <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-neutral-700">
                    {shown === "failed" ? "The cover could not be shown. Reload the page; if you were signed out, sign in again." : "Building the cover…"}
                  </p>
                )}
              </>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-neutral-700">
                {!hasCover ? (
                  "Include some articles first; the cover is made from one of their photos."
                ) : unsaved ? (
                  "The article list has unsaved changes. Save or undo them to see the cover."
                ) : (
                  <>
                    <span>The cover is not worked out yet. Showing it fetches the edition&apos;s photos and has Claude look at them, which takes up to a minute the first time.</span>
                    <button type="button" onClick={() => setAsked(true)} className={button}>
                      Show the cover
                    </button>
                  </>
                )}
              </div>
            )}
            {busy && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/85 p-4 text-center text-sm font-medium" data-cover-busy>
                <span>
                  Updating the cover…
                  <span className="mt-1 block text-xs font-normal text-neutral-700">A few seconds; about half a minute when the AI paints a new picture.</span>
                  <span className="mt-2 block text-base">
                    <Elapsed />
                  </span>
                </span>
              </div>
            )}
          </div>
          {hasCover && <p className="mt-2 text-sm text-neutral-700">{(mode && MODE_TEXT[mode]) || "The photo is chosen automatically from the opening articles."}</p>}
          {current && <p className="mt-1 text-sm text-neutral-700">Photo from: {current.title}</p>}
        </figure>

        {!locked && (
          <div className="min-w-0">
            <h3 className="font-bold">Choose the cover photo</h3>
            <p className="mt-1 text-sm text-neutral-700">
              Click a photo to see it larger. Nothing changes until you press <strong>Put this on the cover</strong>.
            </p>

            <div className="mt-3 rounded border border-neutral-300 bg-neutral-100 p-3">
              {chosen ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a stored post image on the site's own bucket */}
                  <img src={chosen.image} alt="" className="max-h-72 w-full rounded object-contain" />
                  <p className="mt-2 text-sm">
                    <span className="font-medium">Selected:</span> {chosen.title}
                    {selected === onCover && !changed && " (this is the cover now)"}
                  </p>
                </>
              ) : (
                <p className="py-6 text-center text-sm text-neutral-700">
                  <span className="font-medium">Automatic:</span> the application takes the first article whose photo suits a
                  cover.
                </p>
              )}
            </div>

            <div role="radiogroup" aria-label="Cover photo" className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">
              <button
                type="button"
                role="radio"
                aria-checked={selected === null}
                onClick={() => setSelected(null)}
                title="Let the application choose the cover photo"
                className={`flex aspect-video items-center justify-center rounded border-2 bg-white text-sm font-medium ${
                  selected === null ? "border-sky-600 ring-2 ring-sky-300" : "border-neutral-300 hover:border-neutral-500"
                }`}
              >
                Automatic
              </button>
              {choices.map((choice, index) => (
                <button
                  key={choice.postId}
                  type="button"
                  role="radio"
                  aria-checked={selected === choice.postId}
                  onClick={() => setSelected(choice.postId)}
                  title={`${index + 1}. ${choice.title}`}
                  className={`relative aspect-video overflow-hidden rounded border-2 bg-neutral-200 ${
                    selected === choice.postId ? "border-sky-600 ring-2 ring-sky-300" : "border-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a stored post image on the site's own bucket */}
                  <img src={choice.image} alt={choice.title} loading="lazy" className="h-full w-full object-cover" />
                  <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 text-xs font-medium text-white">{index + 1}</span>
                  {choice.postId === onCover && (
                    <span className="absolute inset-x-0 bottom-0 bg-green-800/90 py-0.5 text-center text-xs font-medium text-white">On the cover</span>
                  )}
                </button>
              ))}
            </div>

            <form action={choose} className="mt-4">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="postId" value={selected ?? ""} />
              <input type="hidden" name="showLine" value={withLine ? "1" : "0"} />
              <input type="hidden" name="line" value={text} />
              <label className="flex max-w-xl items-start gap-2.5">
                <input type="checkbox" checked={withLine} onChange={(event) => setWithLine(event.target.checked)} className="mt-0.5 h-4 w-4" data-cover-headline />
                <span>
                  <span className="text-sm font-medium">Print a headline on the cover</span>
                  <span className="block text-xs text-neutral-600">Off by default: the cover then shows the photo, the magazine&apos;s name, the edition and the month.</span>
                </span>
              </label>
              {withLine && (
                <label className="mt-3 block max-w-xl">
                  <span className="text-sm font-medium">The headline</span>
                  <input
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    maxLength={255}
                    placeholder={chosen?.title ?? current?.title ?? "The article's own headline"}
                    className="mt-1 block w-full rounded border border-neutral-300 px-3 py-2 text-sm"
                    data-cover-line
                  />
                  <span className="mt-1 block text-xs text-neutral-600">Leave empty to print the headline of the article the photo comes from.</span>
                </label>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy || unsaved || !changed}
                  title={unsaved ? UNSAVED_MESSAGE : !changed ? "Choose another photo, or turn the headline on or off, first" : "Updates the cover. The PDF is not created here: do that when you are done."}
                  className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {choosing ? "Updating the cover…" : "Put this on the cover"}
                </button>
                {changed && !busy && (
                  <button type="button" onClick={() => (setSelected(pick), setText(line), setWithLine(showLine))} className={button}>
                    Cancel
                  </button>
                )}
                {changed && !busy && <span className="text-sm text-amber-800">Not on the cover yet.</span>}
              </div>
            </form>

            <form action={extend} className="mt-6 border-t border-neutral-200 pt-4">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="style" value={wanted} />
              <h3 className="font-bold">How the photo fills the tall page</h3>
              <div role="radiogroup" aria-label="Cover style" className="mt-2 grid gap-2 xl:grid-cols-3">
                {STYLES.map((entry) => {
                  const unavailable = entry.key === "ai" && !canExtend;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      role="radio"
                      aria-checked={wanted === entry.key}
                      disabled={unavailable}
                      onClick={() => setWanted(entry.key)}
                      className={`rounded border-2 bg-white p-3 text-left text-sm disabled:opacity-50 ${
                        wanted === entry.key ? "border-sky-600 ring-2 ring-sky-300" : "border-neutral-300 hover:border-neutral-500"
                      }`}
                    >
                      <span className="block font-medium">
                        {entry.name}
                        {entry.key === inUse && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-950">in use</span>}
                      </span>
                      <span className="mt-1 block text-neutral-700">{unavailable ? "Not available: no OpenAI API key is set on the server." : entry.text}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy || unsaved || wanted === inUse || changed}
                  title={changed ? "Put the selected photo on the cover first" : unsaved ? UNSAVED_MESSAGE : wanted === inUse ? "This style is already in use" : "Updates the cover in this style. The PDF is not created here."}
                  className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {extending ? "Updating the cover…" : "Use this style"}
                </button>
                {inUse === "ai" && wanted === "ai" && canExtend && hasCover && mode !== null && (
                  <button
                    type="submit"
                    name="repaint"
                    value="1"
                    disabled={busy || unsaved || changed}
                    title="Asks the AI for a different picture above and below the photo. One more request charged to your OpenAI account."
                    className={button}
                  >
                    Paint a new version
                  </button>
                )}
              </div>
              <p className="mt-2 max-w-2xl text-xs text-neutral-600">
                The AI picture is made once for each cover photo (one request charged to your OpenAI account, about half a minute) and is then
                reused every time the PDF is created. Look at the result before publishing. Changing the cover does not create the PDF: press
                &ldquo;Create the PDF&rdquo; at the top when you are done.
              </p>
            </form>

            {rejected && !busy && (
              <div className="mt-6 rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" data-rejected-cover>
                <h3 className="font-bold">The AI picture was painted, but is not used</h3>
                <p className="mt-1">
                  Claude checks every AI cover and found this: <span className="font-medium">{rejected.reason}</span>. So the cover shows the photo on a blurred background instead. The check can be
                  wrong: look at the picture and decide.
                </p>
                {rejected.picture ? (
                  <div className="mt-3 flex flex-wrap items-start gap-4">
                    <a href={rejected.picture} target="_blank" rel="noreferrer" title="Open the picture at full size in a new tab">
                      {/* eslint-disable-next-line @next/next/no-img-element -- served by this app to signed-in users only */}
                      <img src={rejected.picture} alt="The AI cover that was painted" className="w-44 border border-amber-300" />
                    </a>
                    <form action={keep} className="min-w-0 flex-1">
                      <input type="hidden" name="id" value={id} />
                      <p>Click the picture to see it at full size. Look above and below the photo for repeated parts, joins and warped shapes.</p>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <button type="submit" disabled={unsaved || changed} title={changed ? "Put the selected photo on the cover first" : unsaved ? UNSAVED_MESSAGE : "Prints this picture as the cover. Nothing more is charged."} className="rounded bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                          Use this picture anyway
                        </button>
                      </div>
                      <p className="mt-2 text-xs">Or press &ldquo;Paint a new version&rdquo; above for another try (one more request to OpenAI), or choose another style or photo.</p>
                    </form>
                  </div>
                ) : (
                  <p className="mt-2">The picture itself was not kept (it was painted before pictures were kept). Press &ldquo;Paint a new version&rdquo; above to have one painted; if the check objects again, you can then use it all the same.</p>
                )}
              </div>
            )}

            {unsaved && <p className="mt-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">{UNSAVED_MESSAGE}</p>}
            {error && !busy && (
              <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}
              </p>
            )}
            {latest && !busy && !error && !changed && (
              <p role="status" className={`mt-3 text-sm ${latest.note ? "rounded bg-amber-50 px-3 py-2 text-amber-900" : "text-green-800"}`} data-cover-result>
                {latest.note ?? "The cover is updated. It is shown on the left and under “Design the pages”; create the PDF to print it."}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
