/** The keyboard of a phone or a tablet. On iOS it lies over the page, so the playground gets the part that stays in view. */

const touch = matchMedia("(pointer: coarse)");

/** Marks the root with `data-typing` while the keyboard is open. */
export function followKeyboard(root: HTMLElement): () => void {
  const seen = visualViewport!;
  let wide = 0;
  let tallest = 0;
  function fit() {
    // Someone made the whole page larger with two fingers. That is not a keyboard.
    if (seen.scale > 1.01) return;
    tallest = seen.width === wide ? Math.max(tallest, seen.height) : seen.height;
    wide = seen.width;
    // Android makes the page smaller and iOS does not, but both leave much less in view. The bars of the browser are smaller than this.
    root.toggleAttribute("data-typing", touch.matches && tallest - seen.height > 150);
    root.style.height = innerHeight - seen.height > 1 ? `${seen.height}px` : "";
    root.style.translate = seen.offsetTop ? `0 ${seen.offsetTop}px` : "";
  }
  fit();
  seen.addEventListener("resize", fit);
  seen.addEventListener("scroll", fit);
  return () => {
    seen.removeEventListener("resize", fit);
    seen.removeEventListener("scroll", fit);
  };
}
