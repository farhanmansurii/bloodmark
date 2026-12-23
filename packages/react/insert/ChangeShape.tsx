/** Another shape for what is selected. The page shows each one while people point at it. */

import type { FocusEvent, KeyboardEvent, PointerEvent } from "react";
import { take } from "../canvas/controls";
import { useSession } from "../session.ts";
import { Icon, Pop } from "../ui";
import { beside } from "./beside.ts";
import { BlockPicture } from "./Picture";

export function ShapeGrid({ close }: { close: () => void }) {
  const session = useSession();
  const { t } = session;
  const action = session.actions.find(({ id }) => id === "change-shape")!;
  const now = action.value?.(session);
  const show = (id: string) => ({
    onPointerEnter: (event: PointerEvent) => { if (event.pointerType === "mouse") session.try(action, id); },
    onFocus: (event: FocusEvent<HTMLElement>) => { if (event.currentTarget.matches(":focus-visible")) session.try(action, id); },
    onClick: () => { take(session, action, id); close(); },
  });
  return (
    <div
      className="ed-tiles ed-shapes" data-kind="dense" onPointerLeave={() => session.cancel()}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        if (!/^(?:Arrow|Home|End)/.test(event.key)) return;
        event.preventDefault();
        beside([...event.currentTarget.children] as HTMLElement[], event.target as HTMLElement, event.key)?.focus();
      }}
    >
      {session.blocks.filter(({ group }) => group === "shapes").map((block) => (
        <button key={block.id} type="button" className="ed-tile" aria-label={t(block.name)} data-tip={t(block.name)} aria-pressed={block.id === now} {...show(block.id)}>
          <BlockPicture block={block} w={22} h={22} />
        </button>
      ))}
    </div>
  );
}

/** The shape of now in the right panel. A click shows all of them. */
export function ShapeField() {
  const session = useSession();
  const { t } = session;
  const action = session.actions.find(({ id }) => id === "change-shape")!;
  const now = session.blocks.find(({ id }) => id === action.value?.(session));
  const name = now ? t(now.name) : t(session.now.selection.length > 1 ? "Mixed" : "Own shape");
  return (
    <div className="ed-choice">
      <Pop label={`${t("Change the shape")}: ${name}`} side="left" align="start" face={<span className="bm-btn-label"><i>{t("Shape")}</i><span>{name}</span><Icon name="down" /></span>} onLeave={() => session.cancel()}>
        {(close) => <ShapeGrid close={close} />}
      </Pop>
    </div>
  );
}
