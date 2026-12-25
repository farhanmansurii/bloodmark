import { useState } from "react";
import { Button, Icon, Mark, Menu, type MenuItem } from "@bloodmark/react/ui";
import "./bar.css";
import { downloadDocument, downloadWork, editByHand } from "./export";
import { ExportButton } from "./ExportButton";
import { openShelf, prepareShelf, SHELF } from "./Shelf";
import { chooseSheet } from "./files";
import { rename, useStore } from "./store";
import { setTheme, THEMES } from "./theme";
import { phone, show, useMedia, useStuck, useView } from "./view";

/** The name of the document is also the name of the PDF file, so it stands above the paper like the title of a window. */
function Name() {
  const name = useStore((s) => s.name);
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className="pg-file"><input
      className="pg-name" aria-label="Name of the document" data-tip="Rename the document and its PDF file" value={draft ?? name}
      size={Math.min(28, Math.max(4, (draft ?? name).length))} spellCheck={false} autoComplete="off" enterKeyHint="done"
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
        if (e.key === "Escape") e.currentTarget.value = name;
        e.currentTarget.blur();
      }}
      onBlur={(e) => {
        const next = e.target.value.trim();
        if (next && next !== name) rename(next);
        setDraft(null);
      }}
    /><i>.pdf</i></span>
  );
}

function Brand() {
  const stuck = useStuck();
  const broken = useStore((s) => Boolean(s.broken));
  return <h1 className="pg-brand"><Mark off={stuck || broken} /><span>Bloodmark</span></h1>;
}

/** The head of the panel on a wide window. On a phone the bar holds both. */
export function PanelTop() {
  const small = useMedia(phone);
  if (small) return null;
  return (
    <div className="pg-top">
      <Brand />
      <button type="button" className="bm-btn pg-start" data-kind="ghost" popoverTarget={SHELF} onPointerEnter={prepareShelf} onFocus={prepareShelf}>
        <span className="bm-btn-label">Examples<Icon name="down" /></span>
      </button>
    </div>
  );
}

/** Above the paper: its name, and what to do with it. */
export function TopBar() {
  const small = useMedia(phone);
  const stuck = useStuck();
  const old = useStore((s) => s.stale || !s.document);
  const embed = useView((v) => v.embed);
  const theme = useView((v) => v.theme);
  const now = THEMES.find((one) => one.theme === theme)!;

  const exports: MenuItem[] = [
    { label: "Include source data", note: "Anyone who has the PDF can then read the values back out.", on: embed, onSelect: () => show({ embed: !embed }) },
    "-",
    { label: "Download the document as JSON", disabled: old, onSelect: downloadDocument },
    { label: "Download template and data", onSelect: downloadWork },
    "-",
    { label: "One PDF for each line of a spreadsheet", note: "From Excel or CSV. The template and the data here are the example.", onSelect: () => void chooseSheet() },
    { label: "Edit by hand", note: "Opens the finished pages in the editor. The template stays as it is.", disabled: old, onSelect: editByHand },
  ];
  const themes: MenuItem[] = THEMES.map((one) => ({ ...one, checked: one === now, onSelect: () => setTheme(one.theme) }));
  const agent = () => show({ window: "agent" });

  return (
    <header className="pg-bar">
      {small && <Brand />}
      <Name />
      <div className="pg-acts">
        {!small && (
          <>
            <Button kind="ghost" icon="agent" className="pg-agent-open" data-tip="What an AI agent needs to build PDFs here" onClick={agent}><span>Build with an agent</span></Button>
            <Menu label={`Colours: ${now.label}`} square align="end" items={themes}><Icon name={now.icon} /></Menu>
          </>
        )}
        <div className="pg-split">
          <ExportButton />
          {!small && <Menu label="More ways to save" kind={stuck ? "secondary" : "primary"} square align="end" items={exports}><Icon name="down" /></Menu>}
        </div>
        {small && (
          <Menu label="More" square align="end" items={[{ label: "Examples and files", onSelect: openShelf }, { label: "Build with an agent", onSelect: agent }, "-", ...exports, "-", ...themes]}><Icon name="more" /></Menu>
        )}
      </div>
    </header>
  );
}
