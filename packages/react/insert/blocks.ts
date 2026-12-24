/** All ready-made things that come with the editor. Apps add their own with a plugin. */

import type { Block } from "../blocks.ts";
import { CODES } from "./codes.ts";
import { ICONS } from "./icons.ts";
import { LINES } from "./lines.ts";
import { READY } from "./ready.ts";
import { SHAPES } from "./shapes.ts";
import { TABLES } from "./tables.ts";
import { TEXTS } from "./texts.ts";

/** These wait for keys that the engine does not print yet. */
const WAITING = new Set(["check-list", "label", "note"]);

export const BLOCKS: Block[] = [...TEXTS, ...SHAPES, ...LINES, ...TABLES, ...READY, ...CODES, ...ICONS].filter(({ id }) => !WAITING.has(id));
