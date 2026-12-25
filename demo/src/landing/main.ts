/** The landing page. After the first screen comes one invoice with a typo in it, what becomes of it, and what Bloodmark does about it. The scroll tells the story. */

import { loadEngine } from "@bloodmark/core";
import "./landing.css";
import { bars } from "./bars";
import { openers, price } from "./bring";
import { INK } from "./colors";
import { crowd, type Field } from "./guests";
import { header } from "./header";
import { complaint, invoice, layout, LINES, type Layout } from "./letter";
import { calm, keep, later, mix, part, smooth, Spring } from "./motion";
import { doc, engine, files, listen, make, paint, useEngine, widthOf } from "./paper";
import { Printer } from "./printer";
import { Scene, type Look } from "./scene";
import { shelf as newShelf } from "./shelf";
import { DISPLAY, loadFonts } from "./type";

const BAR = 64;
const find = (id: string) => document.getElementById(id)!;

/** Where each part of the story begins, in windows from the top. */
const AT = { away: 0.06, spread: 0.08, stop: 1.12, arrest: 1.5, repair: 2.25, turn: 2.95, done: 3.9 };
/** With reduced motion there is no way between the parts, only the parts. */
const steps = (n: number) => (calm.matches && n > 0 ? (n < 0.4 ? 0 : n < AT.stop ? 0.95 : n < AT.repair ? AT.repair - 0.01 : n < AT.turn ? AT.turn - 0.06 : 9) : n);
const over = (n: number, from: number, to: number) => smooth(part(n, from, to));

/** The first sheet lies on the table as a piece of paper: how much of the window it fills, and how far from the middle, for the words in the corner. */
const LAID = { wide: { size: 0.64, x: 0.13, y: -0.1 }, narrow: { size: 0.72, x: 0, y: -0.11 } };

function look(n: number, wide: boolean, across: number): Look {
  // Until the story begins, the sheet comes up with the page like everything else.
  const below = Math.max(0, -n), laid = wide ? LAID.wide : LAID.narrow;
  n = steps(n);
  // The camera stands still between the two flights, where the falling sheets can be read.
  const still = 0.4, first = over(n, AT.away, 1.05), second = over(n, AT.turn - 0.05, AT.done - 0.12);
  return {
    near: mix(mix(1 + Math.log(laid.size) / Math.log(across), still, first), 0, second),
    laid: 1 - first,
    move: [laid.x * (1 - first), laid.y * (1 - first) + below],
    rain: mix((1 - (1 - part(n, AT.spread, AT.stop + 0.04)) ** 1.7) * 0.56, 1, over(n, AT.turn - 0.05, AT.done - 0.2)),
    red: part(n, AT.stop + 0.05, AT.stop + 0.34),
    turn: part(n, AT.turn + 0.05, AT.done),
    tilt: 0.5 * over(n, 0.3, 1) * (1 - over(n, AT.turn, AT.done - 0.1)),
  };
}

function start() {
  const story = find("story"), end = find("end"), last = find("last"), stage = find("stage"), jail = find("jail"), hero = document.querySelector<HTMLElement>("#hero .page")!, accused = find("accused"), wrong = find("field");
  const scene = new Scene(find("sheets") as HTMLCanvasElement), printer = new Printer({ engine: new URL(import.meta.env.VITE_ENGINE, document.baseURI).href, fonts: files });
  const shelf = newShelf(find("shelf"), printer), drip = header(), said = complaint(engine);
  find("message").textContent = said.message;
  find("hint").textContent = said.hint;

  let L: Layout, field: Field, kinds: Uint8Array, stops = { story: 0, own: 0, end: 0 }, turn = 0, cell = { x: 0, y: 0, w: 1, h: 1 };
  const own = () => invoice(L, { name: "Invoice for you", ink: INK }, "nothing");

  const sheet = price((page) => save(doc([page]), "invoice.pdf"));

  /* What the scroll shows */

  const words = [...document.querySelectorAll<HTMLElement>("#words > div")], from = [-0.08, 0.55, AT.stop + 0.06, AT.repair, AT.done - 0.28];
  let shown = -2, corrected = false;
  const scroll = new Spring(0, 420);
  let running = false, visible = true;
  function show(dt: number) {
    const y = scroll.value, H = L.H, n = (y - stops.story) / H, ending = y > stops.own + 10;
    // The first sheet is taken away: it turns a little while it goes up.
    if (n < 0.1) hero.style.transform = calm.matches ? "" : `rotate(${over(n, -0.9, 0.05) * -3}deg)`;
    visible = (y > stops.story - H - BAR && y < stops.own + BAR) || y > stops.end - H - BAR;
    const now = ending ? { ...look(9, L.wide, field.across), near: calm.matches ? Number(y > stops.end - H * 0.3) : over(y, stops.end - H * 0.66, stops.end - H * 0.04) } : look(n, L.wide, field.across);
    const moving = visible ? scene.draw(now, dt) : false;
    // The bars fall over everything, close around the one wrong word, and go up when its letter is there.
    const place = ending ? 0 : steps(n), fall = over(place, AT.stop - 0.04, AT.stop + 0.3), close = over(place, AT.arrest, AT.arrest + 0.42), lift = over(place, AT.repair + 0.22, AT.turn - 0.1);
    const front = over(place, AT.arrest - 0.06, AT.arrest + 0.34), away = over(place, AT.turn, AT.turn + 0.3);
    jail.style.visibility = fall > 0 && lift < 1 ? "visible" : "hidden";
    jail.style.transform = `translate3d(${mix(0, cell.x, close)}px, ${mix(mix(-H * 1.02, 0, fall), cell.y, close) - lift * H * 1.02}px, 0) scale(${mix(1, cell.w / L.W, close)}, ${mix(1, cell.h / H, close)})`;
    accused.style.visibility = front > 0 && away < 1 ? "visible" : "hidden";
    accused.style.transform = `translate3d(0, ${(1 - front) * H * 0.75 - away * H}px, 0) rotate(${(1 - front) * -5 + away * 4}deg)`;
    const there = ending && now.near > 0.985;
    last.classList.toggle("there", there);
    last.inert = !there;
    const at = ending ? -1 : from.findLastIndex((one) => steps(n) >= one);
    if (at !== shown) {
      shown = at;
      words.forEach((one, i) => { one.classList.toggle("there", i === at); one.classList.toggle("past", i < at); });
      find("words").classList.toggle("there", at >= 0);
    }
    const right = n > AT.repair + 0.12;
    if (right !== corrected && !ending) { corrected = right; wrong.classList.toggle("right", right); if (right) { drip(); listen("totl is now total."); } }
    stage.classList.toggle("free", !ending && now.turn >= 0.97);
    return moving;
  }
  function wake() {
    if (running || document.body.classList.contains("plain")) return;
    running = true;
    keep((dt) => {
      scroll.target = scrollY;
      const moving = scroll.step(dt, 0.2), alive = show(dt);
      return (running = moving || alive);
    });
  }

  /* Size and print */

  function fit() {
    const W = document.documentElement.clientWidth, H = Math.min(innerHeight, 1500) - BAR;
    if (W < 200 || H < 160) return;
    // The bars of a phone's browser come and go while people scroll. That is no new window.
    if (L && W === L.W && Math.abs(H - L.H) < 130) return;
    const old = L && scrollY / (document.documentElement.scrollHeight - innerHeight);
    // The style sheet asks the same.
    const wide = !matchMedia("(max-width: 859px) and (min-height: 500px), (max-aspect-ratio: 105/100)").matches, amount = Math.max(unitOf("{{totl}}."), unitOf("$9,000.00."));
    L = layout(W, H, wide, Math.max(amount, ...(wide ? LINES.wide : LINES.narrow).split("\n").map(unitOf)), amount);
    document.documentElement.style.setProperty("--high", `${H}px`);
    document.documentElement.style.setProperty("--foot", `${Math.round(L.wide ? 0 : L.footY + L.small * 1.7)}px`);
    const small = (navigator as { deviceMemory?: number }).deviceMemory! <= 4, across = L.wide ? (small ? 40 : 50) : 36, crowded = crowd(W, H, across, L.wide, L.wide ? 0 : 190);
    kinds = crowded.kinds;
    field = { W, H, across, home: crowded.home, sign: crowded.sign };
    const face = (page: ReturnType<typeof invoice>) => paint(make("canvas"), { w: W, h: H, bg: "#ffffff", elements: page.elements });
    scene.set(field, face(invoice(L, { name: "Invoice", ink: "#000000" }, "{{totl}}", "#ff0000")), face(own()));
    document.querySelectorAll(".count").forEach((one) => { one.textContent = (across * across).toLocaleString("en-US"); });
    shelf.build(L);
    sheet();
    // Where the bars have to stand in the end. The card has no transform while it is measured.
    accused.style.transform = "none";
    wrong.style.setProperty("--letter", `${widthOf("a", 100, DISPLAY.name) / 100}em`);
    const seen = wrong.getBoundingClientRect(), around = stage.getBoundingClientRect(), air = seen.height * 0.06;
    cell = { x: seen.left - around.left - air, y: seen.top - around.top - air, w: seen.width + air * 2, h: seen.height + air * 2 };
    story.style.height = `${Math.round((AT.done + 0.55) * H + H)}px`;
    end.style.height = `${Math.round(H * 1.3)}px`;
    stops = { story: story.offsetTop, own: find("own").offsetTop - BAR, end: end.offsetTop + end.offsetHeight - H - BAR };
    if (old) scrollTo(0, old * (document.documentElement.scrollHeight - innerHeight));
    scroll.jump(scrollY);
    void print(++turn);
    wake();
  }
  const unitOf = (text: string) => widthOf(text, 100, DISPLAY.name, 100 * DISPLAY.tracking) / 100;
  const job = (ids: number[], tile: number) => ({ do: "wall" as const, ids, kinds, field, layout: L, tile });
  /** Prints the wall while the visitor reads the first sheet, from the row of that sheet outwards. */
  async function print(mine: number) {
    const { across, home } = field, near = Math.floor(home / across), rows = Array.from({ length: across }, (_, row) => row).sort((a, b) => Math.abs(a - near) - Math.abs(b - near));
    let spent = 0;
    void printer.ask({ do: "faces", layout: L, tile: scene.faceTile }).then(({ faces }) => {
      if (mine === turn) { scene.faces(faces!); wake(); }
      faces!.forEach((one) => (one as ImageBitmap).close?.());
    });
    // The ready designs come after the wall, also when the wall fails.
    await Promise.allSettled(rows.map(async (row) => {
      const { sheet, took } = await printer.ask(job(Array.from({ length: across }, (_, i) => row * across + i), scene.tile));
      if (mine !== turn) return;
      spent += took!;
      scene.put(row, sheet!);
      (sheet as ImageBitmap).close?.();
      wake();
    }));
    if (mine !== turn) return;
    if (spent) find("speed").textContent = `Your browser printed all of them just now, in ${(spent / 1000).toFixed(1)} seconds.`;
    later(() => void shelf.open());
  }
  scene.onWant = async (id, tile) => {
    const mine = turn, { sheet } = await printer.ask(job([id], tile), true);
    if (mine === turn) { scene.sharpen(id, sheet!); wake(); }
    (sheet as ImageBitmap).close?.();
  };

  /* The hand on the wall */

  const free = () => stage.classList.contains("free");
  const point = (event: PointerEvent) => { if (free()) { scene.hand(event.clientX, event.clientY - BAR); wake(); } };
  const leave = () => { scene.hand(null); wake(); };
  const press = (open?: boolean) => { const now = scene.press(open); stage.classList.toggle("open", now); find("words").classList.toggle("away", now); wake(); };
  stage.onpointermove = stage.onpointerdown = point;
  stage.onpointerleave = stage.onpointercancel = leave;
  // A finger is already gone when its tap counts, so the place is taken from the tap.
  stage.onclick = (event) => { if (free()) { scene.hand(event.clientX, event.clientY - BAR); press(); } };
  addEventListener("keydown", (event) => { if (event.key === "Escape" && scene.opened) press(false); });
  // A quick swipe scrolls the page. A finger that rests first moves over the wall.
  let touched = 0;
  stage.addEventListener("touchstart", (event) => { touched = event.timeStamp; }, { passive: true });
  stage.addEventListener("touchmove", (event) => { if (free() && event.timeStamp - touched > 180 && event.cancelable) event.preventDefault(); else touched = Infinity; }, { passive: false });

  /* The end */

  async function save(document: object, as: string) {
    try {
      const { pdf } = await printer.ask({ do: "pdf", document, files }, true);
      const link = make("a", { href: URL.createObjectURL(new Blob([pdf as BlobPart], { type: "application/pdf" })), download: as });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    } catch (error) {
      console.error("The PDF was not made.", error);
      listen("The PDF was not made. Reload the page and try again.");
    }
  }
  find("save").onclick = async () => {
    const button = find("save") as HTMLButtonElement, { size: [w, h], elements } = own();
    button.disabled = true;
    await save(doc([{ w, h, bg: "#ffffff", elements }]), "released.pdf");
    button.disabled = false;
  };

  addEventListener("scroll", () => { if (scene.opened) press(false); wake(); }, { passive: true });
  let waiting = 0;
  addEventListener("resize", () => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(fit); });
  calm.addEventListener("change", wake);
  new IntersectionObserver(([one]) => { if (one.isIntersecting) find("shelf").classList.add("seen"); }, { threshold: 0.12 }).observe(find("shelf"));
  document.body.classList.add("ready");
  fit();
}

openers();
bars();
// Without the engine or a graphics card, the words of the page stay and every link works.
Promise.all([loadEngine(import.meta.env.VITE_ENGINE), loadFonts()])
  .then(([one, fonts]) => { useEngine(one, fonts); start(); })
  .catch((error) => { console.error("The page could not be drawn.", error); document.body.classList.remove("ready"); document.body.classList.add("plain"); });
