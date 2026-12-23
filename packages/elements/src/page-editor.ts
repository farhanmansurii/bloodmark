/** `<page-editor>`: the place for the page editor in a page that is not made with React. */

export const PAGE_EDITOR_TAG = "page-editor";

/** Registers the element. `mount` puts the editor into it, with the document of its `document` attribute. */
export function definePageEditor(mount: (host: HTMLElement, document?: unknown) => void) {
  if (customElements.get(PAGE_EDITOR_TAG)) return;
  class PageEditor extends HTMLElement {
    // No shadow root: the stylesheets of the editor would not reach into it.
    connectedCallback() {
      this.style.display = "block";
      const json = this.getAttribute("document");
      mount(this, json ? JSON.parse(json) : undefined);
      this.dispatchEvent(new CustomEvent("ready"));
    }
  }
  customElements.define(PAGE_EDITOR_TAG, PageEditor);
}
