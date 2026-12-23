/** The versions of the document, in place of the right panel. Point at one, and the pages show it. */

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { paintPage } from "@bloodmark/core";
import { saveJson } from "../save.ts";
import { useNow, useSession } from "../session.ts";
import { useStore } from "../store.ts";
import { arrows, Button, IconButton } from "../ui";
import { inWords } from "./history.ts";
import type { Version, Why } from "./room.ts";
import { PICTURE, type History } from "./versions.ts";

export const useHistory = <R,>(pick: (now: History) => R): R => useStore(useSession().versions.state, pick);

/** What made a version, when it was not only the clock. */
const CAUSES: Partial<Record<Why, string>> = { start: "As it was opened", export: "Exported", back: "Before you went back" };

/** "Today", "Yesterday", then the date. The browser knows these words in every language. */
function dayOf(time: number, locale: string): string {
  const day = (at: number) => new Date(at).setHours(0, 0, 0, 0);
  const ago = Math.round((day(Date.now()) - day(time)) / 86_400_000);
  const words = ago < 2
    ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-ago, "day")
    : new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", ...(ago > 300 ? { year: "numeric" } : {}) }).format(time);
  return words.charAt(0).toLocaleUpperCase(locale) + words.slice(1);
}
/** "Today, 14:32" */
export const momentOf = (time: number, locale: string) => `${dayOf(time, locale)}, ${clock(time, locale)}`;
const clock = (time: number, locale: string) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(time);

/** "Today, 14:32" for the version on the pages. */
export function useMoment(): string | null {
  const { host: { locale } } = useSession();
  const version = useHistory((s) => s.list.find((one) => one.id === s.shown));
  return version ? version.name ?? momentOf(version.time, locale) : null;
}

export function Picture({ blob }: { blob?: Blob }) {
  const image = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    image.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <span className="ed-shot">{blob && <img ref={image} alt="" />}</span>;
}

/** The document as it is now. */
function Now({ chosen }: { chosen: boolean }) {
  const session = useSession();
  const { t, versions, host: { locale } } = session;
  useNow((s) => s.photos);
  useNow((s) => s.canUndo);
  const newest = useHistory((s) => s.list[0]);
  const { doc } = session.editor;
  const since = versions.since;
  const drawn = session.page(since?.spots.page ?? 0, doc);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (drawn) paintPage(canvas.current!, drawn.picture, 0, Math.min(PICTURE.w / drawn.w, PICTURE.h / drawn.h), devicePixelRatio);
  }, [drawn?.picture]);
  const words = since ? inWords(since.what, t) : "";
  return (
    <li data-chosen={chosen || undefined}>
      <button type="button" className="ed-version" aria-pressed={chosen} onPointerEnter={(e) => { if (e.pointerType === "mouse") void versions.look(null); }} onFocus={() => void versions.look(null)} onClick={() => void versions.stay(null)}>
        <span className="ed-shot"><canvas ref={canvas} aria-hidden="true" /></span>
        <span><b>{t("Now")}</b><small>{words || (newest && `${t("No changes since")} ${clock(newest.time, locale)}`)}</small></span>
      </button>
    </li>
  );
}

function Name({ version, done }: { version: Version; done: () => void }) {
  const { t, versions } = useSession();
  const left = useRef(false);
  const end = (name?: string) => {
    if (left.current) return;
    left.current = true;
    if (name !== undefined && name.trim() !== (version.name ?? "")) void versions.change(version.id, { name: name.trim() });
    done();
  };
  return (
    <input
      className="bm-field" aria-label={t("Name of this version")} placeholder={t("Name of this version")} defaultValue={version.name} autoFocus spellCheck={false} autoComplete="off" enterKeyHint="done" maxLength={80}
      onFocus={(e) => e.target.select()} onBlur={(e) => end(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
        e.preventDefault();
        e.stopPropagation();
        end(e.key === "Enter" ? e.currentTarget.value : undefined);
      }}
    />
  );
}

function Row({ version }: { version: Version }) {
  const session = useSession();
  const { t, versions, host: { locale } } = session;
  const { id, name, time, why, what } = version;
  const stays = useHistory((s) => s.stays === id);
  const shown = useHistory((s) => s.shown === id);
  const naming = useHistory((s) => s.naming === id);
  const row = useRef<HTMLLIElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (stays || naming) row.current!.scrollIntoView({ block: "nearest" }); }, [stays, naming]);
  const words = [name && clock(time, locale), CAUSES[why] && t(CAUSES[why]), inWords(what, t)].filter(Boolean).join(" · ");
  return (
    <li ref={row} data-chosen={stays || undefined} data-shown={shown || undefined}>
      <button
        ref={button} type="button" className="ed-version" aria-pressed={stays}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") void versions.look(id); }} onFocus={(e) => { if (e.target.matches(":focus-visible")) void versions.look(id); }}
        onClick={() => void versions.stay(id)} onDoubleClick={() => versions.state.set({ naming: id })}
      >
        <Picture blob={version.picture} />
        <span>{!naming && <b>{name ?? clock(time, locale)}</b>}<small>{words}</small></span>
      </button>
      {naming && <Name version={version} done={() => { versions.state.set({ naming: null }); button.current?.focus({ preventScroll: true }); }} />}
      {stays && !naming && (
        <div className="ed-version-acts">
          <Button size="s" kind="primary" onClick={() => void versions.goBack(id)}>{t("Go back to this")}</Button>
          <IconButton size="s" label={t(name ? "Rename" : "Give it a name")} icon="pencil" onClick={() => versions.state.set({ naming: id })} />
        </div>
      )}
    </li>
  );
}

export function VersionsPanel() {
  const session = useSession();
  const { t, versions, host: { locale } } = session;
  const list = useHistory((s) => s.list);
  const stays = useHistory((s) => s.stays);
  const full = useHistory((s) => s.full);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!panel.current!.contains(before)) panel.current!.focus({ preventScroll: true });
    return () => { if (document.activeElement === document.body) before?.focus({ preventScroll: true }); };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (stays === null) versions.open(false);
      else void versions.stay(null);
    } else arrows(event, [...event.currentTarget.querySelectorAll<HTMLElement>(".ed-version")], "ArrowUp", "ArrowDown");
  }
  const dated = list.map((version) => ({ version, day: dayOf(version.time, locale) }));
  return (
    <section className="ed-panel ed-versions" ref={panel} tabIndex={-1} aria-label={t("Versions")} onKeyDown={onKeyDown}>
      <header className="ed-top">
        <h2>{t("Versions")}</h2>
        <IconButton label={t("Close")} shortcut="Esc" icon="close" onClick={() => versions.open(false)} />
      </header>
      <div className="ed-body" onPointerLeave={() => void versions.look(stays)}>
        <Button icon="bookmark" onClick={() => void versions.keepOwn()}>{t("Keep this version")}</Button>
        <ol><Now chosen={stays === null} /></ol>
        {[...new Set(dated.map((one) => one.day))].map((day) => (
          <section key={day} aria-label={day}>
            <h3>{day}</h3>
            <ol>{dated.filter((one) => one.day === day).map(({ version }) => <Row key={version.id} version={version} />)}</ol>
          </section>
        ))}
      </div>
      <footer data-full={full || undefined}>
        <p>{t(full ? "This browser has no room left for new versions." : "They are kept in this browser only.")} <button type="button" onClick={() => saveJson(session)}>{t("Save a copy as a file")}</button></p>
      </footer>
    </section>
  );
}
