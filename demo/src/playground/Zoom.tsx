import { IconButton, Menu, mod } from "@bloodmark/react/ui";
import { fitNow, FULL, goToPage, zoomStep, zoomTo } from "./desk";
import { useStore } from "./store";
import { phone, useMedia, useView } from "./view";

/** The page in front, and the size of the pages. */
export function Zoom() {
  const pages = useStore((s) => s.picture?.pages.length ?? 1);
  const page = useView((v) => v.page);
  const scale = useView((v) => v.scale);
  const fit = fitNow(useView((v) => v.fit));
  const moving = useView((v) => v.moving);
  // Two fingers or a double tap do it there, and the size shows only when the page is not as wide as the screen.
  const small = useMedia(phone);
  const quiet = small && fit === "width";
  const percent = `${Math.round((scale / FULL) * 100)}%`;
  const place = `Page ${Math.min(page, pages - 1) + 1} of ${pages}`;
  const share = (size: number) => ({ label: `${size}%`, checked: !fit && percent === `${size}%`, onSelect: () => zoomTo(size / 100) });
  if (quiet && pages === 1) return null;
  return (
    <div className="pg-zoom" data-moving={moving || undefined}>
      {pages > 1 && (
        <Menu label={`${place}. Go to a page`} size="s" align="end" items={Array.from({ length: pages }, (_, i) => ({ label: `Page ${i + 1}`, checked: i === page, onSelect: () => goToPage(i) }))}>{place}</Menu>
      )}
      {!small && <IconButton label="Zoom out" shortcut={`${mod}−`} icon="minus" size="s" onClick={() => zoomStep(-1)} />}
      {!quiet && (
        <Menu
          label={`${percent}. Size of the pages`} size="s" align="end"
          items={[
            { label: "Fit width", checked: fit === "width", onSelect: () => zoomTo("width") },
            { label: "Whole page", checked: fit === "page", onSelect: () => zoomTo("page") },
            "-", share(50), { ...share(100), shortcut: `${mod}0` }, share(200),
          ]}
        ><span className="pg-percent">{percent}</span></Menu>
      )}
      {!small && <IconButton label="Zoom in" shortcut={`${mod}+`} icon="plus" size="s" onClick={() => zoomStep(1)} />}
    </div>
  );
}
