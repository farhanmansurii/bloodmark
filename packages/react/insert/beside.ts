/** The tile that lies next to another one, as people see them. */
export function beside(tiles: HTMLElement[], from: HTMLElement, key: string): HTMLElement | undefined {
  const at = tiles.indexOf(from);
  if (key === "ArrowRight") return tiles[at + 1];
  if (key === "ArrowLeft") return tiles[at - 1];
  if (key === "Home") return tiles[0];
  if (key === "End") return tiles.at(-1);
  const own = from.getBoundingClientRect();
  const middle = own.left + own.width / 2;
  const down = key === "ArrowDown";
  const rest = tiles.map((tile) => ({ tile, box: tile.getBoundingClientRect() })).filter(({ box }) => (down ? box.top > own.bottom - 4 : box.bottom < own.top + 4));
  const row = down ? Math.min(...rest.map(({ box }) => box.top)) : Math.max(...rest.map(({ box }) => box.top));
  const far = ({ left, width }: DOMRect) => Math.abs(left + width / 2 - middle);
  return rest.filter(({ box }) => Math.abs(box.top - row) < 8).sort((a, b) => far(a.box) - far(b.box))[0]?.tile;
}
