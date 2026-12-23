import { useMemo, useRef } from "react";
import { Editor, type Doc } from "../editor/index.ts";

/** Keep one headless editor for a document. Controlled hosts pass the next doc in. */
export function useEditor(doc: Doc) {
  const ref = useRef<Editor | null>(null);
  const json = JSON.stringify(doc);
  return useMemo(() => {
    if (!ref.current || JSON.stringify(ref.current.doc) !== json) {
      const next = new Editor(doc);
      if (ref.current) {
        next.zoom = ref.current.zoom;
        next.page = Math.min(ref.current.page, next.doc.pages.length - 1);
        next.mentionProvider = ref.current.mentionProvider;
        next.mentionHooks = ref.current.mentionHooks;
        next.selectionPolicy = ref.current.selectionPolicy;
        next.constraints = ref.current.constraints;
      }
      ref.current = next;
    }
    return ref.current;
  }, [json]);
}
