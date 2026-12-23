/** The left panel: the data, the template and the document, and what is wrong with them. */

import { Activity, useId, useRef } from "react";
import { Button, Tabs } from "@bloodmark/react/ui";
import { DataCode, DocumentCode, TemplateCode } from "./Code";
import { DataForm } from "./DataForm";
import { DropZone, FileStrip } from "./FileStrip";
import "./panel.css";
import { ProblemList } from "./ProblemList";
import { set, useStore, type Pane } from "./store";
import { PanelTop } from "./TopBar";

const PANES: { value: Pane; label: string }[] = [
  { value: "data", label: "Data" },
  { value: "template", label: "Template" },
  { value: "document", label: "Document" },
];

/** Only other work changes the name and the jump at once. A new key then puts each view back at its start. */
function useWork(): number {
  const name = useStore((s) => s.name);
  const jump = useStore((s) => s.jump);
  const last = useRef({ name, jump, work: 0 });
  const { work } = last.current;
  last.current = { name, jump, work: name !== last.current.name && jump !== last.current.jump ? work + 1 : work };
  return last.current.work;
}

export function Panel() {
  const pane = useStore((s) => s.pane);
  const view = useStore((s) => s.dataView);
  const id = useId();
  const work = useWork();
  const shown = pane === "data" ? view : pane;
  // A hidden view keeps its scroll position, its undo steps and what was typed.
  const mode = (name: typeof shown) => (name === shown ? "visible" : "hidden");
  return (
    <section className="pg-panel" aria-label="Data and template">
      <PanelTop />
      <header className="pg-head">
        <Tabs kind="line" label="What to edit" value={pane} options={PANES} controls={id} onChange={(next) => set({ pane: next })} />
        {pane === "data" && (
          <Button kind="ghost" size="s" icon="code" aria-pressed={view === "json"} data-tip={view === "json" ? "Show the data as a form" : "Show the data as JSON"} onClick={() => set({ dataView: view === "json" ? "form" : "json" })}>JSON</Button>
        )}
      </header>
      <div className="pg-view" id={id} role="tabpanel" aria-label={PANES.find(({ value }) => value === pane)!.label}>
        <Activity mode={mode("form")}><DataForm key={work} /></Activity>
        <Activity mode={mode("json")}><DataCode key={work} /></Activity>
        <Activity mode={mode("template")}><FileStrip /><TemplateCode key={work} /></Activity>
        <Activity mode={mode("document")}><DocumentCode key={work} /></Activity>
      </div>
      <ProblemList />
      <DropZone />
    </section>
  );
}
