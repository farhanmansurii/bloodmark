/** What a web page has that does not print, after it was opened as a template. */

import { Button, Dialog } from "@bloodmark/react/ui";
import "./sheet-dialog.css";
import { show, useView } from "./view";

export function NotesDialog() {
  const notes = useView((v) => v.notes), open = useView((v) => v.window === "notes"), close = () => show({ window: null });
  return (
    <Dialog open={open} onClose={close} title="What does not print" width={560}>
      {open && (
        <div className="bm-dialog-body pg-each">
          <p className="pg-each-note">The page is a template now. These parts of it print in another way, or not at all.</p>
          <ul>{notes.map(({ line, message }) => <li key={message}>{line && <b>Line {line} </b>}{message}</li>)}</ul>
          <Button kind="primary" onClick={close}>OK</Button>
        </div>
      )}
    </Dialog>
  );
}
