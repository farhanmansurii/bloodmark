import { Button, Icon } from "./ui";
import { MM } from "./geometry.ts";
import { kindOf, nameOf } from "./names.ts";
import { boxAround, useNow, useSession } from "./session.ts";

/** One calm line over the foot of the pages. */
export function Notes() {
  const { t } = useSession();
  const note = useNow((s) => s.note);
  const broken = useNow((s) => s.broken);
  if (broken) return <div className="ed-note" role="alert"><Icon name="problem" /><p>{broken}</p><Button size="s" onClick={() => location.reload()}>{t("Reload")}</Button></div>;
  return (
    <div role="status">
      {note && <div className="ed-note" data-icon={note.icon}><Icon name={note.icon} /><p>{note.text}</p>{note.action && <Button size="s" onClick={note.action.run}>{note.action.label}</Button>}</div>}
    </div>
  );
}

/** What a screen reader says about the selection. */
export function Spoken() {
  const session = useSession();
  const { t } = session;
  const selection = useNow((s) => s.selection);
  useNow((s) => (s.acting || s.typing ? null : s.doc));
  const frames = session.now.acting || session.now.typing ? [] : session.framesOf(selection);
  if (!frames.length) return <p className="ed-spoken" role="status" />;
  const [{ el }] = frames;
  const { x, y } = boxAround(frames);
  const what = frames.length > 1 ? `${frames.length} ${t("elements")}` : el.type === "text" ? `${t(kindOf(el))}: ${nameOf(el, t)}` : nameOf(el, t);
  return <p className="ed-spoken" role="status">{what}. X {(x / MM).toFixed(1)}, Y {(y / MM).toFixed(1)} mm</p>;
}
