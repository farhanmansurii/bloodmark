/** The dock at the foot: what people can put on a page, and the size of the pages. Pick a tool, then draw at any size, or click for a normal size. */

import { Icon, IconButton, Menu, type IconName } from "./ui";
import { pickImage } from "./clipboard.ts";
import { useNow, useSession, type Tool } from "./session.ts";
import { Zoom } from "./Zoom";

const TOOLS: { tool: Tool; label: string; icon: IconName; key: string }[] = [
  { tool: "select", label: "Select", icon: "cursor", key: "V" },
  { tool: "text", label: "Text", icon: "text", key: "T" },
  { tool: "rect", label: "Rectangle", icon: "rect", key: "R" },
  { tool: "ellipse", label: "Ellipse", icon: "ellipse", key: "O" },
  { tool: "line", label: "Line", icon: "line", key: "L" },
];
const MORE: { tool: Tool; label: string; icon: IconName }[] = [
  { tool: "star", label: "Star", icon: "star" }, { tool: "triangle", label: "Triangle", icon: "triangle" }, { tool: "curve", label: "Curve", icon: "curve" },
];
export function Tools() {
  const session = useSession();
  const { t } = session;
  const tool = useNow((s) => s.tool);
  const more = MORE.find((one) => one.tool === tool);
  return (
    <div className="ed-dock">
      <div className="ed-tools" role="toolbar" aria-label={t("Tools")}>
        {TOOLS.map((one) => (
          <IconButton key={one.tool} label={t(one.label)} shortcut={one.key} icon={one.icon} aria-pressed={tool === one.tool} onClick={() => session.pick(one.tool)} />
        ))}
        <span className="ed-more" data-on={more ? "" : undefined}>
          <Menu label={t("More shapes")} square items={MORE.map((one) => ({ label: t(one.label), icon: one.icon, checked: tool === one.tool, onSelect: () => session.pick(one.tool) }))}>
            <Icon name={more?.icon ?? "star"} />
          </Menu>
        </span>
        <IconButton label={t("Image")} icon="image" onClick={() => void pickImage(session)} />
      </div>
      <Zoom />
    </div>
  );
}
