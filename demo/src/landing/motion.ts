/** Springs and one clock. Everything that moves on the page goes through here. */

/** In a worker nobody can be asked, so the page tells it. */
export const calm = typeof matchMedia === "undefined" ? { matches: false, addEventListener() {} } as unknown as MediaQueryList : matchMedia("(prefers-reduced-motion: reduce)");
export const clamp = (n: number, from = 0, to = 1) => Math.max(from, Math.min(to, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const part = (n: number, from: number, to: number) => clamp((n - from) / (to - from));
export const smooth = (t: number) => t * t * (3 - 2 * t);

/** A weight on a spring. It keeps its speed when the target changes, so it can be caught and sent back at any time. */
export class Spring {
  speed = 0;
  target: number;
  constructor(public value: number, public stiffness = 170, public damping = 2 * Math.sqrt(stiffness)) {
    this.target = value;
  }
  jump(value: number) {
    this.value = this.target = value;
    this.speed = 0;
  }
  /** True while it moves. */
  step(dt: number, near = 0.001): boolean {
    if (calm.matches) this.jump(this.target);
    for (let left = dt; left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.speed += ((this.target - this.value) * this.stiffness - this.speed * this.damping) * h;
      this.value += this.speed * h;
    }
    if (Math.abs(this.target - this.value) > near || Math.abs(this.speed) > near * 10) return true;
    this.jump(this.target);
    return false;
  }
}

type Step = (dt: number, now: number) => boolean;
const steps = new Set<Step>();
let clock = 0;
let last = 0;
function tick(now: number) {
  // After a hidden tab or a long pause, the motion goes on from where it was.
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  clock = 0;
  for (const step of [...steps]) if (!step(dt, now)) steps.delete(step);
  if (steps.size && !clock) clock = requestAnimationFrame(tick);
}
/** Calls `step` in every frame until it answers false. */
export function keep(step: Step) {
  steps.add(step);
  if (clock) return;
  last = performance.now();
  clock = requestAnimationFrame(tick);
}
/** From 0 to 1. With reduced motion, only the end. */
export const run = (ms: number, step: (t: number) => void) => new Promise<void>((done) => {
  if (calm.matches) return step(1), done();
  let spent = 0;
  keep((dt) => {
    spent += dt * 1000;
    step(clamp(spent / ms));
    if (spent < ms) return true;
    done();
    return false;
  });
});
/** Work that can wait until the page has nothing to show. */
export const later = (work: () => void) => { if ("requestIdleCallback" in window) requestIdleCallback(work, { timeout: 1200 }); else setTimeout(work, 60); };
