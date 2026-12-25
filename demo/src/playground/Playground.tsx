import { useRef } from "react";
import { Splitter, Toaster, Tooltips } from "@bloodmark/react/ui";
import { AgentDialog } from "./AgentDialog";
import { CommandMenu } from "./CommandMenu";
import { NotesDialog } from "./NotesDialog";
import { Panel } from "./Panel";
import { Sheet } from "./Sheet";
import { SheetDialog } from "./SheetDialog";
import { Shelf } from "./Shelf";
import { Stage } from "./Stage";
import { Thread } from "./Thread";
import { TopBar } from "./TopBar";

export function Playground() {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div className="pg" ref={root}>
      <TopBar />
      <Sheet><Panel /></Sheet>
      <Splitter label="Width of the panel" target={root} name="--panel" initial={innerWidth < 1100 ? 380 : 424} min={320} max={860} />
      <Stage />
      <Thread />
      <Shelf />
      <CommandMenu />
      <AgentDialog />
      <SheetDialog />
      <NotesDialog />
      <Tooltips />
      <Toaster />
    </div>
  );
}
