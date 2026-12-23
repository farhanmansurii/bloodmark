/** What stands in the bar beside a table. */

import { Act, type BarPart } from "../canvas/controls";
import { openTable } from "./cells.ts";

export const TABLE_BAR: BarPart = {
  id: "table", when: (els) => els.length === 1 && Boolean(openTable(els[0])), clear: [18, 8],
  body: () => <Act id="header" />,
};
