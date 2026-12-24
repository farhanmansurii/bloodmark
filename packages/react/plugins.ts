/** What an app adds to the editor: own blocks, own commands, own parts of the right panel and of the bar beside the selection. */

import type { ComponentType } from "react";
import type { Doc, Element } from "@bloodmark/editor";
import type { Action } from "./actions.ts";
import type { Block } from "./blocks.ts";
import type { BarPart } from "./canvas/controls";
import type { IconName } from "./ui";

export type PanelGroup = { id: string; /** Shows for this selection. An empty list is the page itself. */ when: (els: Element[]) => boolean; body: ComponentType<{ els: Element[] }> };

/** Opens another kind of file. `read` makes a document of it, or throws an error that says in plain words what is wrong. */
export type Reader = { /** As in a file field: `.pdf,application/pdf`. */ accept: string; fits: (file: File) => boolean; read: (file: File) => Promise<Doc> };
/** A button at the head of the right panel with a list of commands. The search has them too. */
export type PluginMenu = { label: string; icon: IconName; actions: Action[] };

/** `bar` adds to the bar beside the selection. `canvas/Bar.tsx` says how. */
export type Plugin = { name: string; blocks?: Block[]; actions?: Action[]; groups?: PanelGroup[]; bar?: BarPart[]; menus?: PluginMenu[]; readers?: Reader[] };
