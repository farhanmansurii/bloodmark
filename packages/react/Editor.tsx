import { EditorApp, type EditorAppProps } from "./EditorApp";

/** Product editor. Pass `document` and `onChange` for controlled mode. */
export function Editor(props: EditorAppProps) {
  return <EditorApp {...props} />;
}

export type { EditorAppProps as EditorProps };
