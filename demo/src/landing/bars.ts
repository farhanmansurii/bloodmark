/** The prison bars in the headline. They fall over the whole first sheet and close around the files, as they do later in the story. Whoever touches one makes it shake. */

import { calm, clamp, keep, Spring } from "./motion";

/** One em of the headline is 1000 units. */
const HIGH = 1160;
/** From the fall until the files are locked in, in milliseconds. */
const LONG = 1750;

export function bars() {
  const cell = document.querySelector<SVGSVGElement>(".cell svg")!, drawn = [...cell.querySelectorAll<SVGPathElement>(".bar")], edge = cell.querySelector(".edge")!;
  const all = drawn.map((path) => ({ path, x: Number(path.dataset.x), bend: new Spring(0, 2600, 9), at: HIGH / 2 }));
  let running = false, last: number | null = null;
  function shake() {
    if (running) return;
    running = true;
    keep((dt) => {
      const moving = all.filter(({ bend }) => bend.step(dt, 0.4)).length > 0;
      for (const { path, x, bend, at } of all) path.setAttribute("d", `M${x} 0Q${(x + bend.value * 2).toFixed(1)} ${at.toFixed(0)} ${x} ${HIGH}`);
      // Every bar has a thin edge of paper, so the letters stay readable behind it.
      edge.setAttribute("d", drawn.map((path) => path.getAttribute("d")).join(""));
      return (running = moving);
    });
  }
  function hit(one: (typeof all)[number], force: number, at = HIGH / 2) {
    if (calm.matches) return;
    one.at = clamp(at, HIGH * 0.25, HIGH * 0.75);
    one.bend.speed = clamp(one.bend.speed + force, -5200, 5200);
    shake();
  }
  const rattle = () => all.forEach((one, i) => hit(one, (i % 2 ? -1 : 1) * (2600 - i * 140)));
  const place = (event: PointerEvent) => { const box = cell.getBoundingClientRect(); return [((event.clientX - box.left) / box.width) * cell.viewBox.baseVal.width, ((event.clientY - box.top) / box.height) * HIGH]; };
  cell.onpointermove = (event) => {
    const [x, y] = place(event), from = last ?? x;
    last = x;
    for (const one of all) if ((from < one.x) !== (x < one.x)) hit(one, Math.sign(x - from) * clamp(Math.abs(x - from) * 40, 1500, 4600), y);
  };
  cell.onpointerleave = () => { last = null; };
  cell.onpointerdown = rattle;

  /** The bars are as large as the sheet at first. */
  async function fall() {
    const word = getComputedStyle(cell.closest("h1")!).fontFamily;
    await Promise.race([document.fonts.load(`40px ${word}`), new Promise((done) => { setTimeout(done, 1200); })]).catch(() => undefined);
    cell.classList.add("shut");
    if (calm.matches || scrollY > innerHeight * 0.3) return;
    const page = document.querySelector<HTMLElement>("#hero .page")!, all = page.getBoundingClientRect(), own = cell.getBoundingClientRect();
    const large = (up: number) => `translate(${all.left - own.left}px, ${all.top - own.top - up * (all.bottom + 40)}px) scale(${all.width / own.width}, ${all.height / own.height})`;
    // The buttons work while the bars are over them.
    cell.style.pointerEvents = "none";
    const show = cell.animate([
      { transform: large(1), easing: "cubic-bezier(0.6, 0, 0.9, 0.7)" },
      { transform: large(0), offset: 0.26 },
      { transform: large(0), offset: 0.52, easing: "cubic-bezier(0.7, 0, 0.15, 1)" },
      { transform: "none" },
    ], { duration: LONG, delay: 250, fill: "backwards" });
    setTimeout(() => { rattle(); page.animate([{ translate: "0 0" }, { translate: "0 9px", easing: "ease-out" }, { translate: "0 0" }], { duration: 300 }); }, 250 + LONG * 0.26);
    // The files turn red when the bars have them.
    cell.parentElement!.animate([{ color: "#1c1f26" }, { color: "#1c1f26", offset: 0.86 }, {}], { duration: LONG + 250 });
    await show.finished;
    cell.style.pointerEvents = "";
    rattle();
  }
  void fall();
}
