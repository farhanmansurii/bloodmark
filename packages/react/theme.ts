/** Colours that an app can change. Everything else comes from the tokens in `ui/ui.css`. */

import type { CSSProperties } from "react";

export type EditorTheme = {
  /** Text, icons and the main button. */
  ink?: string;
  desk?: string;
  panel?: string;
  /** Selection, focus and guides. */
  accent?: string;
  line?: string;
};

const NAMES: Record<keyof EditorTheme, string> = { ink: "--ink", desk: "--desk", panel: "--sheet", accent: "--blue", line: "--rule" };

export const themeVars = (theme: EditorTheme = {}): CSSProperties =>
  Object.fromEntries(Object.entries(theme).filter(([, value]) => value).map(([key, value]) => [NAMES[key as keyof EditorTheme], value]));
