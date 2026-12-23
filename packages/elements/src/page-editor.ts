/** `<page-editor>` hosts the React editor as a custom element. */

export type PageEditorElement = HTMLElement & {
  documentJson?: unknown;
};

const TAG = "page-editor";

export function definePageEditor(mount: (host: HTMLElement, doc?: unknown) => void) {
  if (customElements.get(TAG)) return;
  class PageEditor extends HTMLElement {
    static get observedAttributes() {
      return ["src"];
    }
    connectedCallback() {
      const shadow = this.shadowRoot ?? this.attachShadow({ mode: "open" });
      shadow.innerHTML = `<style>:host{display:block;min-height:480px}</style><div class="mount" part="editor"></div>`;
      const host = shadow.querySelector(".mount") as HTMLElement;
      const raw = this.getAttribute("document");
      const doc = raw ? JSON.parse(raw) : undefined;
      mount(host, doc);
      this.dispatchEvent(new CustomEvent("ready"));
    }
  }
  customElements.define(TAG, PageEditor);
}

export { TAG as PAGE_EDITOR_TAG };
