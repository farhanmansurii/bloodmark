/** A canvas that nobody sees, on the page or in a worker. The painter of the core asks for the type of the page. */
export const surface = (w = 1, h = 1): HTMLCanvasElement =>
  typeof OffscreenCanvas === "undefined" ? Object.assign(document.createElement("canvas"), { width: w, height: h }) : (new OffscreenCanvas(Math.max(1, w), Math.max(1, h)) as unknown as HTMLCanvasElement);
