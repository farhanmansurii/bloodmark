/** Finds blocks by words, as the search of all commands does. */

import type { Block } from "../blocks.ts";
import { search } from "../command/match.ts";

/** The blocks that fit what someone typed, the best ones first. The name counts more than `words` and the group. */
export const findBlocks = (blocks: Block[], query: string, t = (words: string) => words): Block[] =>
  search(blocks.map((block) => ({ block, label: t(block.name), words: `${block.name} ${block.words ?? ""} ${block.group}` })), query).map(({ block }) => block);
