/** The page editor, for small changes by hand to one document. It brings everything but its two stylesheets. */

import { useEffect, useId, useLayoutEffect, useState, useSyncExternalStore, type FocusEvent, type ReactNode } from "react";
import type { ConstraintPolicy, Doc, MentionHooks, MentionProvider, MentionTrigger, SelectionPolicy } from "@bloodmark/editor";
import { PageMenu } from "./canvas/Menu";
import { Inspector } from "./Inspector";
import { copy, paste } from "./clipboard.ts";
import { onKeyDown } from "./keys.ts";
import type { Plugin } from "./plugins.ts";
import { Notes, Spoken } from "./Notes";
import { Overview } from "./pages/Overview";
import { VersionsPanel } from "./pages/VersionsPanel";
import { Keys } from "./command/Keys";
import { Search } from "./command/Search";
import { Session, SessionContext } from "./session.ts";
import { Side } from "./Side";
import { Stage } from "./Stage";
import type { Design } from "./start/begin.ts";
import { Start } from "./start/Start";
import { useStore } from "./store.ts";
import { Strip } from "./Strip";
import { themeVars, type EditorTheme } from "./theme";
import { Tools } from "./Tools";
import { Toaster, Tooltips } from "./ui";

export type EditorAppProps = {
  /** The document on screen. Pass what `onChange` gives you to keep it. */
  document?: Doc;
  /** The first document, when the editor keeps the changes itself. */
  defaultDocument?: Doc;
  /** Gets the complete document, with its images inside, after every change. */
  onChange?: (document: Doc) => void;
  /** Also the name of the PDF file. */
  name?: string;
  onRename?: (name: string) => void;
  mentionProvider?: MentionProvider;
  mentionTriggers?: MentionTrigger[];
  mentionHooks?: MentionHooks;
  selectionPolicy?: SelectionPolicy;
  constraints?: ConstraintPolicy;
  /** Own blocks, commands and parts of the right panel. */
  plugins?: Plugin[];
  theme?: EditorTheme;
  locale?: string;
  /** Where `engine.wasm` is. */
  wasmUrl?: string;
  /** One line that stands in the right panel while nothing is selected. */
  notice?: string;
  /** Next to the mark, at the head of the left panel. */
  brand?: ReactNode;
  /** Buttons of the app, next to "Export PDF". */
  actions?: ReactNode;
  /** Finished pages that people can begin with, next to an empty one. */
  designs?: Design[];
  /** The id of this document. With it, this browser keeps the document and versions of it while people work. */
  keep?: string;
  /** Its keys work from the start, for a page that is only the editor. */
  autoFocus?: boolean;
};

/** Enough room for both panels beside a page. */
const roomy = matchMedia("(min-width: 1080px)");
const watchRoom = (watcher: () => void) => {
  roomy.addEventListener("change", watcher);
  return () => roomy.removeEventListener("change", watcher);
};

/** The words can change their look while people type, and then the focus is in these parts for a moment. Another window can take it too. */
const isStillTyping = ({ relatedTarget: next }: FocusEvent) => !document.hasFocus() || Boolean((next as Element | null)?.closest("[data-words]"));

export function EditorApp(props: EditorAppProps) {
  const { document: given, defaultDocument, name, brand, actions, theme, locale = "en", wasmUrl = "engine.wasm" } = props;
  const [session] = useState(() => new Session(name ?? "Untitled", props.keep));
  const isRoomy = useSyncExternalStore(watchRoom, () => roomy.matches);
  const picked = useStore(session.store, (s) => s.selection.length > 0);
  const looksBack = useStore(session.versions.state, (s) => s.open);
  const spread = useStore(session.pages.state, (s) => s.spread);
  const id = useId();
  const side = isRoomy ? undefined : id;

  session.host = { onChange: props.onChange, onRename: props.onRename, locale };
  session.plugins = props.plugins ?? [];
  session.designs = props.designs ?? [];
  useLayoutEffect(() => {
    const next = given ?? (session.given ? null : defaultDocument);
    // The app gives back what it got from us. That is not a new document.
    if (!next || next === session.given) return;
    session.given = next;
    session.versions.next = props.keep ?? null;
    void session.open(next).then((wrong) => { if (wrong) session.store.set({ broken: wrong }); });
  }, [given]);
  useLayoutEffect(() => {
    if (name) session.store.set({ name });
  }, [name]);
  useLayoutEffect(() => {
    const { mentionProvider = null, mentionTriggers = session.editor.mentionTriggers, mentionHooks = {}, selectionPolicy = {}, constraints = {} } = props;
    Object.assign(session.editor, { mentionProvider, mentionTriggers, mentionHooks, selectionPolicy, constraints });
  });
  useEffect(() => session.start(new URL(wasmUrl, document.baseURI).href), []);
  useEffect(() => {
    session.versions.start();
    return () => session.versions.stop();
  }, []);
  useEffect(() => { if (props.autoFocus) session.root.focus({ preventScroll: true }); }, []);

  return (
    <SessionContext value={session}>
      <div
        className="bm ed" ref={(node) => { if (node) session.root = node; }} tabIndex={-1} lang={locale} data-picked={picked || undefined} data-past={looksBack || undefined} data-spread={spread || undefined} style={themeVars(theme)}
        // A button can go away with what it did, such as "Delete". Then the keys belong to the pages again.
        onClick={() => requestAnimationFrame(() => { if (document.activeElement === document.body) session.root.focus({ preventScroll: true }); })}
        onKeyDown={(event) => onKeyDown(session, event)} onKeyUp={(event) => { if (event.key.startsWith("Arrow")) session.settle(); }}
        onBlur={(event) => { session.settle(); if (!isStillTyping(event)) session.endTyping(); }}
        onCopy={(event) => copy(session, event)} onCut={(event) => copy(session, event, true)} onPaste={(event) => void paste(session, event)}
      >
        <Side id={side} brand={brand} />
        <div className="ed-stage">
          <Strip side={side} actions={actions} />
          <Stage />
          {spread && <Overview />}
          <Notes />
          <PageMenu />
          <Spoken />
          <Tools />
          <Search />
          <Keys />
        </div>
        {looksBack ? <VersionsPanel /> : <Inspector notice={props.notice} actions={actions} />}
        <Start brand={brand} />
        <Tooltips />
        <Toaster />
      </div>
    </SessionContext>
  );
}
