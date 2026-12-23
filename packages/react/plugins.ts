/** What an app adds to the editor: own blocks, own commands, own parts of the right panel and of the bar beside the selection. */

import type { ComponentType } from "react";
import type { Element } from "@bloodmark/editor";
import type { Action } from "./actions.ts";
import type { Block } from "./blocks.ts";
import type { BarPart } from "./canvas/controls";

export type PanelGroup = { id: string; /** Shows for this selection. An empty list is the page itself. */ when: (els: Element[]) => boolean; body: ComponentType<{ els: Element[] }> };

/** `bar` adds to the bar beside the selection. `canvas/Bar.tsx` says how. */
export type Plugin = { name: string; blocks?: Block[]; actions?: Action[]; groups?: PanelGroup[]; bar?: BarPart[] };
