import { useEffect, useRef, useState } from "react";
import { Button, Dialog, Icon } from "@bloodmark/react/ui";
import { Turns } from "./Turns";
import { show, useView } from "./view";

const START = `Make a PDF template for me with Bloodmark. Read ${new URL("llms.txt", document.baseURI).href} first, it explains the format and the commands. What I need: `;
const PROMPT = `${START}\n\nShow me the pages as pictures before you say it is done.`;

export function AgentDialog() {
  const open = useView((v) => v.window === "agent");
  const box = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    // On a phone, focus would bring up the keyboard over the text.
    if (!open || matchMedia("(pointer: coarse)").matches) return;
    box.current!.focus();
    box.current!.setSelectionRange(START.length, START.length);
  }, [open]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(box.current!.value);
    } catch {
      box.current!.select();
      document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <Dialog open={open} onClose={() => show({ window: null })} title="Build with an agent" width={540}>
      <div className="bm-dialog-body pg-agent">
        <p>Say what you need, then give this prompt to your AI agent.</p>
        <textarea ref={box} className="bm-field" aria-label="Prompt for the agent" defaultValue={PROMPT} spellCheck={false} />
        <footer>
          <a className="bm-btn" data-kind="ghost" href="docs.html">Read the guide</a>
          <a className="bm-btn" data-kind="ghost" href="llms.txt">Plain text</a>
          <Button kind="primary" onClick={copy}>
            <Turns now={copied ? 1 : 0}>
              <><Icon name="copy" />Copy the prompt</>
              <><Icon name="check" />Copied</>
            </Turns>
          </Button>
        </footer>
      </div>
    </Dialog>
  );
}
