/** The sheet of keys. It says which key does something, and what a key does: people type a word in it, or press the keys. */

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { capsOf, keysOf, pressed, type ActionGroup } from "../actions.ts";
import { useNow, useSession, type Session } from "../session.ts";
import { Float, Icon, IconButton } from "../ui";
import { GROUPS } from "./finds.ts";
import { search } from "./match.ts";

type Line = { label: string; words?: string; keys?: string[]; caps: string[]; /** What the hand does meanwhile. */ then?: string };

/** What a text does with keys while people type. `writer.ts` holds them. */
const TYPING: Line[] = [
  ...([["Bold", "mod+b", "strong thick"], ["Italic", "mod+i", "slanted"], ["Underline", "mod+u", "line"], ["List", "mod+shift+8", "bullets points"], ["Numbers", "mod+shift+7", "list ordered"]] as const)
    .map(([label, keys, words]) => ({ label, words: `${words} text type`, keys: [keys], caps: capsOf(keys) })),
  { label: "Begin a list", words: "bullets type dash", caps: ["-", "Space"] },
];
/** `gestures.ts` does these. */
const MOUSE: Line[] = ([
  ["Move in a straight line", "shift", "drag"], ["Move a copy", "alt", "drag", "duplicate"], ["Move without lining up", "mod", "drag", "snap guides free"],
  ["Keep the proportions", "shift", "drag a corner", "size square circle"], ["Turn in steps", "shift", "turn", "rotate angle"],
  ["Select one more", "shift", "click", "several add"], ["Select inside a group", "mod", "click", "deep"], ["See the distances", "alt", "point", "measure gap between"], ["Type, or go inside", "", "double click", "edit group"], ["Zoom at the pointer", "mod", "wheel", "scroll pinch"],
] as const).map(([label, held, then, words]) => ({ label, words: `${words ?? ""} mouse pointer ${held}`, caps: held ? capsOf(held) : [], then }));

/** The rows of the sheet, group by group. Commands of an app are in it too. */
function linesOf(session: Session): { title: string; lines: Line[] }[] {
  const { t } = session;
  const translated = (line: Line) => ({ ...line, label: t(line.label), then: line.then && t(line.then) });
  const first: ActionGroup[] = ["edit", "text", "arrange"];
  const groups = [...GROUPS].sort(([a], [b]) => (first.indexOf(a) + 1 || 9) - (first.indexOf(b) + 1 || 9));
  return [
    ...groups.map(([group, title]) => ({
      title: t(title),
      lines: [
        ...session.actions.filter((action) => action.group === group && keysOf(action).length > 0).map((action): Line => {
          const keys = keysOf(action);
          const [one] = keys;
          // Four arrows are one row: what they share, then each of them.
          const many = typeof action.keys === "object" && !Array.isArray(action.keys);
          return { label: t(action.label), words: `${action.words ?? ""} ${keys.join(" ")}`, keys, caps: many ? [...capsOf(one).slice(0, -1), ...keys.map((key) => capsOf(key).at(-1)!)] : capsOf(one) };
        }),
        ...(group === "text" ? TYPING.map(translated) : []),
      ],
    })),
    { title: t("With the mouse"), lines: MOUSE.map(translated) },
  ].filter(({ lines }) => lines.length);
}

export function Keys() {
  return useNow((s) => s.window === "keys") ? <Sheet /> : null;
}

function Sheet() {
  const session = useSession();
  const { t } = session;
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  /** The keys that someone pressed to learn what they do. */
  const [held, setHeld] = useState<string | null>(null);
  const groups = useMemo(() => linesOf(session), []);
  const lines = groups.flatMap((group) => group.lines);
  const fits = new Set(held ? lines.filter(({ keys }) => keys?.includes(held)) : [...search(lines, query), ...lines.filter(({ caps }) => caps.at(-1) === query.trim().toUpperCase())]);
  const wide = Math.min(960, innerWidth - 16);

  useLayoutEffect(() => field.current!.focus(), []);
  // What people type or press next takes the place of the last keys.
  useLayoutEffect(() => { if (held) field.current!.select(); }, [held]);
  useLayoutEffect(() => { if (query) list.current!.querySelector("li:not([data-off])")?.scrollIntoView({ block: "nearest" }); }, [query]);

  function close() {
    session.store.set({ window: null });
    session.desk.focus();
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    event.stopPropagation();
    const name = pressed(event.nativeEvent);
    if (name === "?" && !query) { event.preventDefault(); return close(); }
    // These belong to the field itself, and a key that is only held says nothing yet.
    const own = /^(?:(?:mod|alt|shift)\+)*(?:arrow(?:left|right)|backspace|home|end)$|^mod\+[acvxz]$/.test(name) && query && !held;
    const isPress = /^(?:other\+)?(?:mod|alt)\+(?!meta$|control$|alt$|shift$)/.test(name) || /^(?:shift\+)?(?:tab|enter|arrow\w+|page\w+|f\d+)$/.test(name) || (!query && /^(?:backspace|delete)$/.test(name));
    if (own || !isPress) return;
    event.preventDefault();
    setHeld(name);
    setQuery(capsOf(name).join(" "));
  }
  return (
    <Float at={{ left: (innerWidth - wide) / 2, right: (innerWidth - wide) / 2, top: 0, bottom: innerHeight }} side="right" align="center" gap={0} label={t("All keys")} className="bm-pop ed-keys" role="dialog" onClose={(event) => { if (event?.type !== "blur") close(); }}>
      <div className="ed-ask">
        <span className="ed-lead"><Icon name="keyboard" /></span>
        <input
          ref={field} aria-label={t("Find a key")} placeholder={t("Type a word, or press the keys")} value={query} spellCheck={false} autoComplete="off" autoCapitalize="off"
          onChange={(event) => { setHeld(null); setQuery(event.target.value); }} onKeyDown={onKeyDown}
        />
        <small role="status">{query.trim() && !fits.size && t(held ? "These keys do nothing" : "Nothing fits")}</small>
        <IconButton label={t("Close")} shortcut="Esc" icon="close" size="s" onClick={close} />
      </div>
      <div className="ed-sheet" ref={list}>
        {groups.map(({ title, lines }) => (
          <section key={title}>
            <h3>{title}</h3>
            <ul>
              {lines.map((line) => (
                <li key={`${line.label} ${line.then ?? ""}`} data-off={(query.trim() && !fits.has(line)) || undefined}>
                  <span>{line.label}</span>
                  {line.caps.map((cap) => <kbd key={cap}>{cap}</kbd>)}
                  {line.then && <small>{line.then}</small>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Float>
  );
}
