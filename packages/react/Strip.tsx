/** Above the paper: undo and redo, and the name of the document. */

import { useState, type ReactNode } from "react";
import { IconButton, mod } from "./ui";
import { ExportButton } from "./ExportButton";
import { useHistory, useMoment } from "./pages/VersionsPanel";
import { useNow, useSession, useView } from "./session.ts";

/** The name of the document is also the name of the PDF file. */
function Name() {
  const session = useSession();
  const { t } = session;
  const name = useNow((s) => s.name);
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? name;
  return (
    <label className="ed-title" data-tip={t("Rename the document and its PDF file")}>
      {/* The words behind the field give it its width. */}
      <span className="ed-fit">
        <span aria-hidden="true">{shown}</span>
        <input
          aria-label={t("Name of the document")} value={shown} spellCheck={false} autoComplete="off" enterKeyHint="done"
          onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
            if (e.key === "Escape") e.currentTarget.value = name;
            e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const next = e.target.value.trim();
            if (next && next !== name) session.rename(next);
            setDraft(null);
          }}
        />
      </span>
      <i>.pdf</i>
    </label>
  );
}

/** `side` is the id of the left panel, when it has to be opened. */
export function Strip({ side, actions }: { side?: string; actions?: ReactNode }) {
  const session = useSession();
  const { t } = session;
  const canUndo = useNow((s) => s.canUndo);
  const canRedo = useNow((s) => s.canRedo);
  const under = useView((v) => v.under);
  const looksBack = useHistory((s) => s.open);
  const moment = useMoment();
  return (
    <header className="ed-strip" data-under={under || undefined}>
      {/* A press leaves the focus where it is, so people can undo while they type. */}
      <div className="ed-set" onMouseDown={(e) => e.preventDefault()}>
        {side && <IconButton label={t("Elements and pages")} icon="layers" popoverTarget={side} />}
        <IconButton label={t("Undo")} shortcut={`${mod}Z`} icon="undo" disabled={!canUndo} onClick={() => session.undo()} />
        <IconButton label={t("Redo")} shortcut={`⇧${mod}Z`} icon="redo" disabled={!canRedo} onClick={() => session.redo()} />
        {session.versions.on && <IconButton className="ed-roomy" label={t("Versions")} icon="clock" aria-pressed={looksBack} onClick={() => session.versions.open()} />}
      </div>
      {moment ? <p className="ed-title" data-past="">{moment}</p> : <Name />}
      <div className="ed-set ed-right">
        <IconButton label={t("Search")} shortcut={`${mod}K`} icon="search" onClick={() => session.act("search")} />
        {/* On a phone the right panel is only there for a selected element. */}
        <div className="ed-set ed-small">{actions}<ExportButton small /></div>
      </div>
    </header>
  );
}
