import { useRef } from "react";
import { Button, Icon, mod } from "@bloodmark/react/ui";
import { exportPdf } from "./export";
import { errorsIn, inWords } from "./problems";
import { useStore } from "./store";
import { Turns } from "./Turns";
import { phone, useMedia, useStuck, useView } from "./view";

export function ExportButton() {
  const exporting = useView((v) => v.exporting);
  const embed = useView((v) => v.embed);
  const small = useMedia(phone);
  const error = useStore((s) => errorsIn(s.problems)[0]);
  const off = useStuck() && error;
  // The label and its width stay while the button says "Exported".
  const source = useRef(embed);
  if (exporting !== "done") source.current = embed;
  return (
    <Button
      kind={off ? "secondary" : "primary"} className="pg-export" busy={exporting === "busy"} aria-disabled={off ? true : undefined}
      data-tip={off ? `An error stops the PDF: ${inWords(error)}` : "Save the PDF file"} data-key={off ? undefined : `${mod}S`} onClick={exportPdf}
    >
      <Turns now={exporting === "busy" ? 1 : exporting === "done" ? 2 : 0}>
        <><Icon name={off ? "problem" : "download"} />Export {source.current ? (small ? "with data" : "with source data") : small ? "" : "PDF"}</>
        <><i className="pg-spin" />Exporting</>
        <><Icon name="check" />Exported</>
      </Turns>
    </Button>
  );
}
