/** `<bloodmark-text>`: a box for text with bold and italic words, links, headings and lists. Its value is Markdown, so it goes into a PDF as it is. */

import { fromMarkdown, isMention, plainText, runLabel, toMarkdown, type Block } from "@bloodmark/editor";
import { fromHtml, isAddress, readAddress, toHtml } from "../react/clip.ts";
import { drawLines } from "../react/lines.ts";
import { PLAIN, Writer, type Look } from "../react/writer.ts";
import { dress, icon } from "./look.ts";
import { makePdf, type PdfOptions } from "./pdf.ts";

export { setEngine, type FontFile, type PdfOptions } from "./pdf.ts";

export type Format = "bold" | "italic" | "bullet" | "number" | "heading1" | "heading2" | "heading3" | "text";
/** A button of your own. `run` gets the box, which can `insert` words or `format` the selected ones. */
export type OwnButton = { label: string; /** What the button shows. Without it, the label. */ content?: string | Node; run: (box: BloodmarkText) => void };

const onMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");
const keys = (key: string) => (onMac ? `⌘${key}` : `Ctrl+${key}`);
/** What Markdown cannot say goes away here, and not only when the text is saved. */
const keep = (blocks: Block[]) => fromMarkdown(toMarkdown(blocks.map((block) => ({ ...block, runs: block.runs.map((run) => (isMention(run) ? { text: runLabel(run) } : run)) }))));
/** A link that a PDF may hold. The words of any other one stay. */
const safe = (blocks: Block[]) => blocks.map((block) => ({ ...block, runs: block.runs.map((run) => (run.link && !isAddress(run.link) ? { ...run, link: undefined, underline: undefined } : run)) }));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (string | Node)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// On a server there is no page, and the import must not fail there.
const Base = globalThis.HTMLElement ?? (class {} as typeof HTMLElement);

export class BloodmarkText extends Base {
  static formAssociated = true;
  static observedAttributes = ["value", "label", "placeholder", "readonly", "disabled", "required"];

  #form = this.attachInternals();
  #label = el("span", { className: "bmt-label", hidden: true });
  #bar = el("div", { className: "bmt-bar", role: "toolbar", ariaLabel: "Format" });
  #field = el("div", { className: "bmt-field", role: "textbox", ariaMultiLine: "true", spellcheck: true, dir: "auto" });
  #box = el("div", { className: "bmt-box" }, this.#bar, this.#field);
  #marks = new Map<Format, HTMLButtonElement>();
  #lines = el("select", { ariaLabel: "Kind of line", title: "Kind of line" }, ...["Text", "Heading 1", "Heading 2", "Heading 3"].map((name, i) => el("option", { value: String(i) }, name)));
  #linkButton = this.#button("Link", () => this.#askLink(), icon("link"), keys("K"));
  #tools: HTMLElement[] = [];
  #writer: Writer;
  #look: Look = PLAIN;
  /** What the box holds, and the words for which that was worked out. */
  #value = "";
  #before = "";
  #touched = false;
  #off = false;

  constructor() {
    super();
    // These come before those of the writer, and a box that only shows text takes nothing in.
    for (const type of ["beforeinput", "keydown", "paste", "cut", "compositionstart"]) this.#field.addEventListener(type, (event) => {
      if (this.#editable) return;
      const { key, ctrlKey, metaKey } = event as KeyboardEvent;
      event.stopImmediatePropagation();
      if (type !== "keydown" || ((ctrlKey || metaKey) && /^[biuyzk]$/i.test(key))) event.preventDefault();
    });
    this.#writer = new Writer(this.#field, fromMarkdown(""), {
      marks: ["bold", "italic"], headings: true, read: fromMarkdown, keep,
      draw: (blocks) => drawLines(this.#field, blocks),
      onChange: (blocks) => {
        this.#touched = true;
        this.#keepValue(toMarkdown(blocks));
        this.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
      },
      onLook: (look) => { this.#look = look; this.#showLook(); },
      onLink: () => this.#askLink(),
    });
    this.#writer.pause();
    this.#makeBar();
    // The events of the parts are not those of the box.
    for (const type of ["input", "change"]) this.#box.addEventListener(type, (event) => event.stopPropagation());
    this.addEventListener("focus", () => this.focus());
    this.addEventListener("focusin", (event) => { if (!this.contains(event.relatedTarget as Node)) this.#before = this.#value; });
    this.addEventListener("focusout", (event) => {
      if (this.contains(event.relatedTarget as Node) || this.#before === this.#value) return;
      this.#before = this.#value;
      this.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  connectedCallback() {
    // A program can set these before this file is loaded.
    for (const name of ["value", "html"] as const) if (Object.hasOwn(this, name)) { const given = this[name]; delete this[name]; this[name] = given; }
    if (!this.hasAttribute("tabindex")) this.tabIndex = -1;
    if (this.#box.parentNode !== this) this.replaceChildren(this.#label, this.#box);
    dress(this.getRootNode() as Document | ShadowRoot);
    this.#writer.resume();
    // An empty field is in the data of its form too.
    this.#form.setFormValue(this.#value);
    this.#showState();
  }
  disconnectedCallback() { this.#writer.pause(); }
  attributeChangedCallback(name: string, _: string | null, value: string | null) {
    if (name === "value") { if (!this.#touched) this.#set(value ?? ""); } else this.#showState();
  }
  formAssociatedCallback() { this.#showState(); }
  formDisabledCallback(off: boolean) { this.#off = off; this.#showState(); }
  formResetCallback() { this.#set(this.getAttribute("value") ?? ""); this.#touched = false; }
  formStateRestoreCallback(state: string) { this.value = state; }

  /** The text as Markdown. */
  get value(): string { return this.#value; }
  set value(value: string) {
    this.#touched = true;
    value = String(value ?? "").replace(/\r\n?/g, "\n");
    // A framework gives back what it just heard, and the caret must not move for that.
    if (value !== this.#value) this.#set(value);
  }
  #set(value: string) {
    this.#writer.set(fromMarkdown(value));
    this.#keepValue(value);
  }
  #keepValue(value: string) {
    this.#value = value;
    this.#form.setFormValue(value);
    this.#showValid();
  }
  /** The text as HTML that is safe to put into a page. */
  get html(): string { return this.#value ? toHtml(this.#writer.blocks) : ""; }
  set html(html: string) { this.value = toMarkdown(keep(fromHtml(String(html ?? "")) ?? fromMarkdown(""))); }
  /** The text without its look. */
  get text(): string { return plainText(this.#writer.blocks); }

  get name() { return this.getAttribute("name") ?? ""; }
  set name(name) { this.setAttribute("name", name); }
  get label() { return this.getAttribute("label") ?? ""; }
  set label(label) { this.setAttribute("label", label); }
  get placeholder() { return this.getAttribute("placeholder") ?? ""; }
  set placeholder(words) { this.setAttribute("placeholder", words); }
  get readOnly() { return this.hasAttribute("readonly"); }
  set readOnly(on) { this.toggleAttribute("readonly", on); }
  get disabled() { return this.hasAttribute("disabled"); }
  set disabled(on) { this.toggleAttribute("disabled", on); }
  get required() { return this.hasAttribute("required"); }
  set required(on) { this.toggleAttribute("required", on); }
  get form() { return this.#form.form; }
  get validity() { return this.#form.validity; }
  get validationMessage() { return this.#form.validationMessage; }
  get willValidate() { return this.#form.willValidate; }
  checkValidity() { return this.#form.checkValidity(); }
  reportValidity() { return this.#form.reportValidity(); }

  /** A PDF of the text, as the bytes of a file. It fails with a message when a letter cannot be printed. */
  toPdf(options?: PdfOptions): Promise<Uint8Array> { return makePdf(toMarkdown(safe(this.#writer.blocks)), options); }

  /** Puts Markdown in the place of the selected words, or at the caret. */
  insert(markdown: string) { this.#writer.put(fromMarkdown(markdown)); }
  /** Changes the selected words or lines, as the buttons do. A second time takes it back. */
  format(format: Format) {
    const writer = this.#writer;
    if (format === "bold" || format === "italic") writer.toggle(format);
    else if (format === "bullet" || format === "number") writer.toggleList(format);
    else { const heading = Number(format.slice(7)) || 0; writer.setHeading(this.#look.heading === heading ? 0 : heading); }
  }
  undo() { this.#writer.undo(); }
  redo() { this.#writer.redo(); }
  /** Puts a button of your own at the end of the bar. Call the answer to take it away. */
  addButton({ label, content = label, run }: OwnButton): () => void {
    const button = this.#button(label, () => run(this), content);
    this.#tools.push(button);
    this.#bar.append(button);
    this.#showState();
    return () => { this.#tools = this.#tools.filter((one) => one !== button); button.remove(); this.#showState(); };
  }
  focus(options?: FocusOptions) {
    if (this.#field.contains(document.activeElement)) return;
    if (!this.#editable) this.#field.focus(options);
    else { this.#writer.focus(); if (!options?.preventScroll) this.#field.scrollIntoView?.({ block: "nearest" }); }
  }
  blur() { this.#field.blur(); }

  get #editable() { return !this.#off && !this.readOnly; }

  #button(label: string, run: () => void, content: string | Node, key = "") {
    const button = el("button", { type: "button", title: key ? `${label} (${key})` : label, ariaLabel: label }, content);
    // A press leaves the caret where it is, and people go on typing.
    button.addEventListener("pointerdown", (event) => event.preventDefault());
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", run);
    return button;
  }
  #makeBar() {
    const mark = (format: Format, label: string, drawn: Parameters<typeof icon>[0], key?: string) => {
      const button = this.#button(label, () => { this.#writer.focus(); this.format(format); }, icon(drawn), key);
      this.#marks.set(format, button);
      return button;
    };
    this.#lines.addEventListener("change", () => { this.#writer.setHeading(Number(this.#lines.value)); this.#writer.focus(); });
    this.#tools = [this.#lines, mark("bold", "Bold", "bold", keys("B")), mark("italic", "Italic", "italic", keys("I")), this.#linkButton, mark("bullet", "List", "bullet"), mark("number", "Numbered list", "number")];
    this.#bar.append(...this.#tools);
    // One stop for the Tab key. The arrow keys go from button to button.
    this.#bar.addEventListener("focusin", (event) => { if (this.#tools.includes(event.target as HTMLElement)) this.#stopAt(event.target as HTMLElement); });
    this.#bar.addEventListener("keydown", (event) => {
      const at = this.#tools.indexOf(event.target as HTMLElement);
      const step = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[event.key];
      if (at < 0 || step === undefined) return;
      event.preventDefault();
      this.#tools.at(step % this.#tools.length)!.focus();
    });
    this.#stopAt(this.#lines);
    this.#showLook();
  }
  #stopAt(tool: HTMLElement) { for (const one of this.#tools) one.tabIndex = one === tool ? 0 : -1; }

  /** The address of a link takes the place of the buttons until it is done. */
  #askLink() {
    if (!this.#editable || !this.#tools[0].isConnected) return;
    const writer = this.#writer;
    const { link } = this.#look;
    const input = el("input", { type: "text", inputMode: "url", autocomplete: "off", spellcheck: false, placeholder: "example.org", ariaLabel: "Address of the link", value: link });
    const close = () => {
      if (!input.isConnected) return;
      writer.mark(false);
      this.#bar.role = "toolbar";
      this.#bar.replaceChildren(...this.#tools);
      this.#writer.focus();
    };
    const done = () => {
      const address = readAddress(input.value);
      if (input.value.trim() && !address) { input.ariaInvalid = "true"; input.focus(); return; }
      if (address || link) writer.link(address ?? "");
      close();
    };
    input.addEventListener("input", () => { input.ariaInvalid = null; });
    const remove = link ? [this.#button("Remove the link", () => { writer.link(""); close(); }, "Remove")] : [];
    const parts = [input, this.#button(link ? "Change the link" : "Add the link", done, link ? "Change" : "Add"), ...remove, this.#button("Cancel", close, "Cancel")];
    this.#bar.role = "group";
    this.#bar.replaceChildren(...parts);
    this.#bar.onkeydown = (event) => {
      if (!input.isConnected) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
      // Without this, Enter would send the form.
      else if (event.key === "Enter" && event.target === input) { event.preventDefault(); done(); }
    };
    writer.mark(true);
    input.focus();
    input.select();
  }

  #showLook() {
    const { bold, italic, list, heading, link } = this.#look;
    const on: Partial<Record<Format, boolean>> = { bold, italic, bullet: list === "bullet", number: list === "number" };
    for (const [format, button] of this.#marks) button.ariaPressed = String(!!on[format]);
    this.#linkButton.ariaPressed = String(!!link);
    this.#lines.value = String(heading);
  }
  #showValid() {
    const missing = this.required && !this.#value.trim();
    // The place of the message must stand on the page.
    if (missing) this.#form.setValidity({ valueMissing: true }, "Please fill out this field.", this.isConnected && this.contains(this.#field) ? this.#field : undefined);
    else this.#form.setValidity({});
  }
  #showState() {
    const field = this.#field;
    const { label } = this;
    this.#label.textContent = label;
    this.#label.hidden = !label;
    field.ariaLabel = label || [...(this.#form.labels ?? [])].map((one) => one.textContent!.trim()).join(" ") || this.getAttribute("aria-label") || "Text";
    field.dataset.placeholder = this.placeholder;
    field.ariaPlaceholder = this.placeholder || null;
    field.contentEditable = this.#editable ? "true" : "false";
    if (this.#off) field.removeAttribute("tabindex"); else field.tabIndex = 0;
    field.ariaReadOnly = this.readOnly ? "true" : null;
    field.ariaDisabled = this.#off ? "true" : null;
    field.ariaRequired = this.required ? "true" : null;
    if (this.#off) this.#form.states.add("off"); else this.#form.states.delete("off");
    for (const tool of this.#bar.querySelectorAll<HTMLButtonElement>("button, select, input")) tool.disabled = !this.#editable;
    this.#showValid();
  }
}

if (globalThis.customElements && !customElements.get("bloodmark-text")) customElements.define("bloodmark-text", BloodmarkText);

declare global {
  interface HTMLElementTagNameMap { "bloodmark-text": BloodmarkText }
}
