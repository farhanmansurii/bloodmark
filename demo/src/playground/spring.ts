import { calm } from "./view";

/** Moves a value to its place and starts at the speed of the finger, in pixels per second. Call the result to catch it on the way. */
export function spring(from: number, to: number, speed: number, step: (value: number) => void, done: () => void): () => void {
  // Damped so that it does not bounce by itself, and at rest after about 0.4 seconds.
  const pull = 17;
  const gap = from - to;
  const push = speed + pull * gap;
  const start = performance.now();
  let frame = requestAnimationFrame(function run(now) {
    const t = Math.max(0, now - start) / 1000;
    const fade = Math.exp(-pull * t);
    const left = (gap + push * t) * fade;
    const pace = push * fade - pull * left;
    if (calm.matches || (Math.abs(left) < 0.3 && Math.abs(pace) < 20)) {
      step(to);
      done();
      return;
    }
    step(to + left);
    frame = requestAnimationFrame(run);
  });
  return () => cancelAnimationFrame(frame);
}
