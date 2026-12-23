/** Theme tokens applied as CSS variables on the editor root. */

export type EditorTheme = {
  ink?: string;
  paper?: string;
  desk?: string;
  accent?: string;
  panel?: string;
  line?: string;
};

export const defaultTheme: Required<EditorTheme> = {
  ink: "#1c1917",
  paper: "#f7f4ee",
  desk: "#e7e1d6",
  accent: "#0f6e56",
  panel: "#faf8f4",
  line: "#d6d0c6",
};

export function themeVars(theme: EditorTheme = {}): Record<string, string> {
  const next = { ...defaultTheme, ...theme };
  return {
    "--ink": next.ink,
    "--paper": next.paper,
    "--desk": next.desk,
    "--accent": next.accent,
    "--panel": next.panel,
    "--line": next.line,
  };
}
