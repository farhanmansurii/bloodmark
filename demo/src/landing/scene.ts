/** All invoices as sheets of paper in space, drawn by the graphics card. `look` says what the story shows, and the hand of the visitor is added to it here. */

import { designAt } from "./designs";
import { GAP, type Field } from "./guests";
import { calm, clamp, mix, Spring } from "./motion";

/** Everything goes from 0 to 1. `near` is how much one sheet fills the window, `rain` how many sheets have fallen, `red` how many are found to be wrong, `turn` how many have turned over to the right side, `laid` how much the first sheet keeps its own place, and `move` how far that is from the middle, in windows. */
export type Look = { near: number; rain: number; red: number; turn: number; tilt: number; laid: number; move: [number, number] };

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 q;                    // x, y, and 1 for the sheet or 0 for its shadow
layout(location=1) in vec4 a;                    // number, its turn in the rain, printed, distance from the first sheet
layout(location=2) in vec3 s;                    // layer of the sharp print, how much of it shows, and the design
uniform vec2 view, cell, lean, nudge; uniform vec3 eye, quick, slow; uniform vec4 look; uniform vec3 open; uniform float across, home, grown, curl;
out vec2 uv, on; out float light, fog, dark; flat out float sheet, soft, layer, sharp, back, red, mine, design;
float chance(float n) { return fract(sin(a.x * 12.9898 + n * 78.233) * 43758.5453); }
float reach(float x) { float k = 1.0 / (1.0 + 0.47047 * x); return 1.0 - (0.3480242 * k - 0.0958798 * k * k + 0.7478556 * k * k * k) * exp(-x * x); }
void main() {
  vec2 at = vec2(mod(a.x, across), floor(a.x / across));
  bool first = a.x == home;
  vec2 k = q.xy - 0.5; sheet = q.z; mine = first ? 1.0 : 0.0;
  // The rain
  float fell = first ? 1.0 : clamp((look.x * 1.3 - a.y) / 0.3, 0.0, 1.0), e = 1.0 - fell;
  if (fell <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float lift = e * e * 900.0 + e * 60.0;
  vec3 spin = (vec3(chance(1.0), chance(2.0), chance(3.0)) - 0.5) * vec3(2.4, 2.8, 1.4) * e;
  vec2 drift = (vec2(chance(4.0), chance(5.0)) - 0.5) * vec2(320.0, 200.0) * e;
  // The wave that turns them over
  float go = clamp((look.z * 1.3 - a.w) / 0.3, 0.0, 1.0) * a.z; go = go * go * (3.0 - 2.0 * go);
  float over = sin(go * 3.14159); lift += over * 130.0; spin.y += go * 3.14159; back = go > 0.5 ? 1.0 : 0.0;
  red = clamp(look.y * 1.5 - min(a.w * 3.0, 0.8) * 0.5 - chance(6.0) * 0.25, 0.0, 0.25) * 4.0;
  // The hand. Sheets further out follow later.
  float far0 = length(at + 0.5 - quick.xy), late = clamp(far0 / 5.0, 0.0, 1.0);
  vec3 hand = mix(quick, slow, late); vec2 d = at + 0.5 - hand.xy; float r = length(d);
  const float S = 0.96; float most = grown - 1.0, g = hand.z * exp(-r * r / (2.0 * S * S));
  float P = hand.z * 0.84 * most * S * 1.2533 * reach(r / (S * 1.41421)) * exp(-r / 26.0);
  float size = (1.0 + most * g) * (1.0 - P / 26.0 * clamp(r - 2.0, 0.0, 1.0));
  vec2 push = r > 0.001 ? d / r * P : vec2(0.0);
  float mark = a.x == open.x ? open.y : 0.0; lift += max(g, mark) * 150.0;
  vec2 pos = (at + 0.5 + push - across * 0.5) * cell + nudge * hand.z;
  // One sheet of paper
  vec2 paper = cell / ${(1 + GAP).toFixed(3)} * size * eye.z; float high = 1.0 - smoothstep(170.0, 700.0, lift), up = clamp(lift / 170.0, 0.0, 1.0);
  soft = mix(0.05, 0.26, up); dark = high * smoothstep(0.0, 26.0, lift) * 0.30;
  float b = 0.24 * e * (chance(7.0) + 0.4) + over * 0.16 + g * 0.045 + mark * 0.02 + (first ? curl : 0.0);
  vec3 w;
  if (sheet > 0.5) {
    w = vec3(k * paper, b * paper.x * (k.x * k.x * 4.0 - 0.33 + k.x * k.y * 0.9));
    w = vec3(w.x * cos(spin.z) - w.y * sin(spin.z), w.x * sin(spin.z) + w.y * cos(spin.z), w.z);
    w = vec3(w.x * cos(spin.y) + w.z * sin(spin.y), w.y, -w.x * sin(spin.y) + w.z * cos(spin.y));
    w = vec3(w.x, w.y * cos(spin.x) - w.z * sin(spin.x), w.y * sin(spin.x) + w.z * cos(spin.x));
    w.z += lift;
  } else w = vec3(k * paper * vec2(max(abs(cos(spin.y)), 0.12), 1.0) * (1.0 + soft) + vec2(0.07, 0.15) * lift, 0.0);
  w.xy += (pos - eye.xy) * eye.z + drift;
  w = vec3(w.x * cos(lean.y) + w.z * sin(lean.y), w.y, -w.x * sin(lean.y) + w.z * cos(lean.y));
  w = vec3(w.x, w.y * cos(lean.x) - w.z * sin(lean.x), w.y * sin(lean.x) + w.z * cos(lean.x));
  // What comes too near to the camera is let through.
  const float F = 1700.0; float z = F / max(F - w.z, 80.0);
  gl_Position = vec4(w.x * z * 2.0 / view.x, -w.y * z * 2.0 / view.y, 0.0, 1.0);
  on = q.xy; if (back > 0.5) on.x = 1.0 - on.x;
  uv = (at + on) / across;
  float slope = b * 8.0 * k.x * (back > 0.5 ? -1.0 : 1.0) + sin(spin.y) * 0.9;
  light = 1.0 - clamp(slope * 0.17 + spin.x * 0.10 * e, -0.04, 0.34);
  fog = open.z * (1.0 - max(up, mark)); layer = s.x; sharp = s.y; design = s.z;
}`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 uv, on; in float light, fog, dark; flat in float sheet, soft, layer, sharp, back, red, mine, design;
uniform sampler2D wrong, right, own; uniform sampler2DArray prints, faces; uniform float faced; uniform vec3 table, ink, blood; out vec4 o;
void main() {
  if (sheet < 0.5) {
    float f = soft * 0.95 + 0.02; vec2 e = smoothstep(vec2(0.0), vec2(f), on) * smoothstep(vec2(0.0), vec2(f), 1.0 - on);
    float d = dark * e.x * e.y * (1.0 - fog); o = vec4(vec3(0.05, 0.10, 0.18) * d, d); return;
  }
  vec3 c;
  if (back > 0.5) {
    if (mine > 0.5) c = texture(own, on).rgb;
    else { c = texture(right, uv).rgb; if (sharp > 0.0) c = mix(c, texture(prints, vec3(on, layer)).rgb, sharp); }
  } else if (mine < 0.5 && faced > 0.5) {
    c = mix(texture(faces, vec3(on, design * 2.0)).rgb, texture(faces, vec3(on, design * 2.0 + 1.0)).rgb, red);
  } else {
    // White, red and black in this print are the paper, the blank and the words.
    vec2 t = texture(wrong, on).rg;
    c = mix(vec3(1.0), blood, red) * t.g + mix(blood, vec3(1.0), red) * max(t.r - t.g, 0.0) + mix(ink, vec3(1.0), red) * (1.0 - t.r);
  }
  o = vec4(mix(min(c * light, 1.0), table, fog), 1.0);
}`;
const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
const TABLE = "#c9dfeb", STEP = 10, WORDS = 7, LAYERS = 10;

export class Scene {
  /** Asks for a sharp print of a sheet. */
  onWant: (id: number, tile: number) => void = () => {};
  sharpTile = 0;
  #gl: WebGL2RenderingContext;
  #u: Record<string, WebGLUniformLocation | null> = {};
  #field!: Field;
  #ratio = 1;
  #count = 0;
  #data = new Float32Array();
  #index = new Float32Array();
  #order: number[] = [];
  #sorted = "";
  #ready = new Float32Array();
  #tile = { w: 0, h: 0, step: 0 };
  #textures: WebGLTexture[] = [];
  #prints: { id: number; shown: number; asked: number }[] = [];
  #turn = 0;
  #dirty = true;
  #quick = [new Spring(0, 420), new Spring(0, 420), new Spring(0, 130)];
  #slow = [new Spring(0, 120), new Spring(0, 120), new Spring(0, 90)];
  #lean = [new Spring(0, 60), new Spring(0, 60)];
  #zoom = new Spring(0, 46);
  #hovered = -1;
  #since = 0;
  #open = -1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = (this.#gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" })!);
    if (!gl) throw new Error("This browser has no WebGL 2.");
    const program = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "The graphics card did not take the program.");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    for (const name of ["view", "cell", "lean", "nudge", "eye", "quick", "slow", "look", "open", "across", "home", "grown", "curl", "wrong", "right", "own", "prints", "faces", "faced", "table", "ink", "blood"]) this.#u[name] = gl.getUniformLocation(program, name);
    // The shadow comes first, then the paper in strips that can bend.
    const mesh = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
    for (let i = 0; i < STEP; i++) { const l = i / STEP, r = (i + 1) / STEP; mesh.push(l, 0, 1, r, 0, 1, l, 1, 1, r, 0, 1, r, 1, 1, l, 1, 1); }
    this.#count = mesh.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    for (const [at, size, from] of [[1, 4, 0], [2, 3, 16]]) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, WORDS * 4, from); gl.vertexAttribDivisor(at, 1); }
    ["wrong", "right", "own", "prints", "faces"].forEach((name, i) => gl.uniform1i(this.#u[name], i));
    gl.uniform3f(this.#u.table, ...rgb(TABLE));
    gl.uniform3f(this.#u.ink, ...rgb("#1c1f26"));
    gl.uniform3f(this.#u.blood, ...rgb("#d0121d"));
    gl.clearColor(...rgb(TABLE), 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  #texture(unit: number, array = false) {
    const gl = this.#gl, kind = array ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (this.#textures[unit]) gl.deleteTexture(this.#textures[unit]);
    gl.bindTexture(kind, (this.#textures[unit] = gl.createTexture()!));
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, unit === 3 ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(kind, key, value);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharp) gl.texParameterf(kind, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return kind;
  }
  /** `wrong` is the side with the typo, which is the same on every sheet, and `own` is the right side of the first sheet. */
  set(field: Field, wrong: HTMLCanvasElement, own: HTMLCanvasElement) {
    const gl = this.#gl, { W, H, across, home } = field, n = across * across;
    this.#field = field;
    this.#ratio = Math.min(devicePixelRatio || 1, W < 700 ? 2 : 1.5);
    this.canvas.width = Math.round(W * this.#ratio);
    this.canvas.height = Math.round(H * this.#ratio);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    for (const [unit, face] of [[0, wrong], [2, own]] as const) {
      this.#texture(unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, face);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    const most = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE)), w = Math.floor(Math.min(W < 700 ? 110 : 160, most / across, most / across / (H / W))), h = Math.floor((w * H) / W);
    const levels = 5;
    this.#tile = { w, h, step: 0 };
    this.#texture(1);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w * across, h * across);
    this.sharpTile = Math.round(Math.min(960, W * 1.2));
    this.#texture(3, true);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, this.sharpTile, Math.floor((this.sharpTile * H) / W), LAYERS);
    this.#prints = Array.from({ length: LAYERS }, () => ({ id: -1, shown: 0, asked: -1 }));
    this.#ready = new Float32Array(n);
    gl.uniform1f(this.#u.faced, 0);
    this.#index = new Float32Array(n * WORDS);
    this.#data = new Float32Array(n * WORDS);
    const [hx, hy] = [home % across, Math.floor(home / across)], far = Math.max(hx, across - hx, hy, across - hy) * 1.25;
    for (let id = 0; id < n; id++) {
      const x = Math.sin(id * 91.7 + 3.1) * 43758.5453, away = Math.min(1, Math.hypot((id % across) - hx, Math.floor(id / across) - hy) / far);
      this.#index.set([id, id === home ? 0 : 0.05 + 0.95 * ((x - Math.floor(x)) * 0.85 + away * 0.15), id === home ? 1 : 0, away, 0, 0, designAt(id, across)], id * WORDS);
    }
    this.#ready[home] = 1;
    this.#sorted = "";
    this.#open = this.#hovered = -1;
    this.#zoom.jump(0);
    gl.uniform2f(this.#u.view, W, H);
    gl.uniform2f(this.#u.cell, W / across, H / across);
    gl.uniform1f(this.#u.across, across);
    gl.uniform1f(this.#u.home, home);
    gl.uniform1f(this.#u.grown, this.#grown);
  }
  get tile() { return this.#tile.w; }
  get #grown() { const { W, across } = this.#field; return Math.min(360, W * 0.66) / (W / across); }

  get faceTile() { return Math.round(Math.min(900, this.#field.W * 0.75)); }
  /** Two sheets for each design: one with the typo, and one that is stopped. */
  faces(sheets: (ImageBitmap | HTMLCanvasElement)[]) {
    const gl = this.#gl, { width, height } = sheets[0];
    this.#texture(4, true);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 7, gl.RGBA8, width, height, sheets.length);
    sheets.forEach((one, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, one));
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.uniform1f(this.#u.faced, 1);
  }
  /** One row of finished documents. */
  put(row: number, sheet: TexImageSource) {
    const gl = this.#gl, { across } = this.#field;
    gl.activeTexture(gl.TEXTURE1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row * this.#tile.h, this.#tile.w * across, this.#tile.h, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    this.#ready.fill(1, row * across, (row + 1) * across);
    // The small sizes are made from the large one, now and then and at the end.
    if (++this.#tile.step % 10 === 0 || this.#tile.step === across) gl.generateMipmap(gl.TEXTURE_2D);
    this.#dirty = true;
  }
  sharpen(id: number, sheet: TexImageSource) {
    const at = this.#prints.findIndex((one) => one.asked === id), gl = this.#gl;
    if (at < 0) return;
    gl.activeTexture(gl.TEXTURE3);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, at, this.sharpTile, Math.floor((this.sharpTile * this.#field.H) / this.#field.W), 1, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    this.#prints[at] = { id, shown: 0, asked: id };
    this.#dirty = true;
  }
  #ask(id: number) {
    if (!this.#ready[id] || id === this.#field.home || this.#prints.some((one) => one.asked === id)) return;
    do this.#turn = (this.#turn + 1) % LAYERS; while (this.#prints[this.#turn].asked === this.#open && this.#open >= 0);
    this.#prints[this.#turn] = { id: -1, shown: 0, asked: id };
    this.onWant(id, this.sharpTile);
  }

  /* The hand */

  /** `x` and `y` are pixels in the picture, and null when the hand is gone. */
  hand(x: number | null, y = 0) {
    const { W, H, across } = this.#field, lean = this.#lean;
    if (x === null) { this.#quick[2].target = this.#slow[2].target = 0; this.#hovered = -1; lean[0].target = lean[1].target = 0; return; }
    [lean[0].target, lean[1].target] = calm.matches ? [0, 0] : [-(y / H - 0.5) * 0.09, (x / W - 0.5) * 0.11];
    if (this.#zoom.target) return;
    const col = clamp((x / W) * across, 0, across - 0.01), row = clamp((y / H) * across, 0, across - 0.01), id = Math.floor(row) * across + Math.floor(col);
    if (id !== this.#hovered) { this.#hovered = id; this.#since = performance.now(); }
    // In the middle of a sheet the picture is calm, and it moves while the hand goes over to the next.
    const at = [col, row].map((n) => { const mid = Math.floor(n) + 0.5; return mid + (n - mid) * 0.3; }), start = this.#quick[2].value < 0.03;
    for (const group of [this.#quick, this.#slow]) { at.forEach((n, i) => { group[i].target = n; if (start) group[i].jump(n); }); group[2].target = 1; }
  }
  /** Flies into the sheet under the hand, or back. True when a sheet is open after it. */
  press(open = !this.#zoom.target) {
    if (open && this.#hovered < 0) return false;
    if (open) { this.#open = this.#hovered; this.#quick[2].target = this.#slow[2].target = 0; }
    this.#zoom.target = Number(open);
    return open;
  }
  get opened() { return this.#zoom.target === 1; }

  /** Draws one picture. True while something is still moving on its own. */
  draw(look: Look, dt: number): boolean {
    const gl = this.#gl, { W, H, across, home } = this.#field, u = this.#u, cell = [W / across, H / across];
    const free = look.turn > 0.97 && look.near < 0.01;
    if (!free) { this.#quick[2].target = this.#slow[2].target = 0; this.#zoom.target = 0; }
    let moving = false;
    for (const spring of [...this.#quick, ...this.#slow, ...this.#lean, this.#zoom]) if (spring.step(dt, 0.0005)) moving = true;
    const hold = this.#quick[2].value, middle = (id: number) => [((id % across) + 0.5 - across / 2) * cell[0], (Math.floor(id / across) + 0.5 - across / 2) * cell[1]];

    // One straight flight into a sheet: it stays on its line while everything else goes past it.
    const fly = (id: number, far: number, t: number) => { const c = Math.exp(t * Math.log(far)), f = (1 - 1 / c) / (1 - 1 / far), [x, y] = middle(id); return [x * f, y * f, c] as const; };
    const zoom = clamp(this.#zoom.value, 0, 1.2), eye = zoom > 0.001 && this.#open >= 0 ? fly(this.#open, Math.min(0.8 * across, (W < 700 ? 0.86 : 0.7) * across), zoom) : fly(home, across * (1 + GAP), look.near);
    if (!this.#zoom.target && zoom < 0.002) this.#open = -1;

    // The sheet under the hand is always whole.
    const big = [this.#grown * cell[0], this.#grown * cell[1]], nudge = [this.#quick[0].value * cell[0], this.#quick[1].value * cell[1]].map((n, i) => { const edge = Math.min((big[i] / 2) * 1.16 + 10, [W, H][i] / 2); return clamp(n, edge, [W, H][i] - edge) - n; });
    if (free && performance.now() - this.#since > 70) {
      const id = this.#open >= 0 ? this.#open : hold > 0.3 ? this.#hovered : -1;
      if (id >= 0) { this.#ask(id); if (this.#open < 0) for (const by of [1, -1, across, -across]) { const next = id + by; if (next >= 0 && next < across * across && Math.abs((next % across) - (id % across)) < 2) this.#ask(next); } }
    } else if (hold > 0.01) moving = true;

    /* Lower sheets are drawn before higher ones. */
    const key = hold > 0.002 || this.#open >= 0 ? `hand ${this.#hovered} ${this.#open}` : look.turn > 0 && look.turn < 1 ? "turn" : "rain";
    if (key !== this.#sorted || !this.#order.length) {
      const all = this.#index, [x, y] = [this.#quick[0].target, this.#quick[1].target];
      const height = key === "rain" ? (id: number) => all[id * WORDS + 1] : key === "turn" ? (id: number) => all[id * WORDS + 1] + (id === home ? -1 : 0) : (id: number) => (id === this.#open ? 9 : 0) - Math.hypot((id % across) + 0.5 - x, Math.floor(id / across) + 0.5 - y);
      const heights = Float64Array.from({ length: across * across }, (_, id) => height(id));
      if (key === "rain") heights[home] = look.rain < 0.05 ? 9 : -1;
      this.#order = Array.from(heights, (_, id) => id).sort((a, b) => heights[a] - heights[b]);
      this.#sorted = key;
      this.#dirty = true;
    }
    for (const print of this.#prints) if (print.id >= 0 && print.shown < 1) { print.shown = Math.min(1, print.shown + dt * 6); this.#dirty = moving = true; }
    if (this.#dirty) {
      const sharp = new Map(this.#prints.flatMap((one, layer) => (one.id >= 0 ? [[one.id, [layer, one.shown]] as const] : [])));
      let fresh = false;
      this.#order.forEach((id, n) => {
        const from = id * WORDS, all = this.#index;
        // A sheet that is printed late turns over late.
        if (this.#ready[id] && all[from + 2] < 1) { all[from + 2] = look.turn > 0 ? Math.min(1, all[from + 2] + dt * 3) : 1; fresh ||= all[from + 2] < 1; }
        const [layer, shown] = sharp.get(id) ?? [0, 0];
        for (let i = 0; i < 4; i++) this.#data[n * WORDS + i] = all[from + i];
        this.#data[n * WORDS + 4] = layer;
        this.#data[n * WORDS + 5] = shown;
        this.#data[n * WORDS + 6] = all[from + 6];
      });
      gl.bufferData(gl.ARRAY_BUFFER, this.#data, gl.DYNAMIC_DRAW);
      this.#dirty = fresh;
      moving ||= fresh;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.lean, look.tilt + this.#lean[0].value * (free ? 1 : 0), this.#lean[1].value * (free ? 1 : 0));
    gl.uniform2f(u.nudge, nudge[0], nudge[1]);
    const at = middle(home), [x, y] = [W, H].map((n, i) => mix(eye[i], at[i], look.laid) - (look.move[i] * n) / eye[2]);
    gl.uniform3f(u.eye, x, y, eye[2]);
    for (const [name, [x, y, z]] of [["quick", this.#quick], ["slow", this.#slow]] as const) gl.uniform3f(u[name], x.value, y.value, z.value);
    gl.uniform4f(u.look, look.rain, look.red, look.turn, 0);
    gl.uniform3f(u.open, this.#open, zoom, 0.55 * clamp(zoom));
    gl.uniform1f(u.curl, Math.sin(Math.PI * clamp((1 - look.near) * 2.2)) * 0.07 * mix(1, 0, look.turn));
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.#count, across * across);
    return moving;
  }
}
