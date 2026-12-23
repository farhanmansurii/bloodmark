/** Types into a field the way a person does, so the browser's own undo still works. */
export function insertText(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  field.focus({ preventScroll: true });
  // execCommand is old, but it is the only call that keeps the undo history of a text field.
  const done = text ? document.execCommand("insertText", false, text) : field.selectionStart === field.selectionEnd || document.execCommand("delete");
  if (done) return;
  field.setRangeText(text, field.selectionStart!, field.selectionEnd!, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
