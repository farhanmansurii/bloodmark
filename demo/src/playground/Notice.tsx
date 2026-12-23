import { Button, Icon } from "@bloodmark/react/ui";
import { errorsIn, goToProblem } from "./problems";
import { useStore } from "./store";
import { useStuck, useView } from "./view";

/** One calm line at the foot of the pages: what is wrong, or a hint on the first visit. */
export function Notice() {
  const broken = useStore((s) => s.broken);
  const picture = useStore((s) => s.picture);
  const empty = useStore((s) => !s.boxes.some((page) => page.length));
  const error = useStore((s) => errorsIn(s.problems)[0]);
  const stuck = useStuck();
  const hint = useView((v) => v.hint);

  if (broken) {
    return (
      <div className="pg-notice" role="alert">
        <Icon name="problem" /><p>The pages stopped. Reload to go on, your work is saved.</p>
        <Button kind="ghost" size="s" onClick={() => location.reload()}>Reload</Button>
      </div>
    );
  }
  if (stuck && error) {
    return (
      <div className="pg-notice" role="status">
        <Icon name="problem" /><p>{picture ? "This is the last good version." : "An error stops the pages."}</p>
        <Button kind="ghost" size="s" onClick={() => goToProblem(error)}>Show the error</Button>
      </div>
    );
  }
  return (
    <p className="pg-hint" data-gone={!hint || empty || undefined} aria-hidden={!hint || undefined}>
      {matchMedia("(pointer: coarse)").matches ? "Tap" : "Click"} anything on the page to change it
    </p>
  );
}
