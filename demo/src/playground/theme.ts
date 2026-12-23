/** Light, dark, or the same as the device. The choice also holds for the editor and the docs. */

import type { IconName } from "@bloodmark/react/ui";
import { show } from "./view";

export type Theme = "light" | "dark" | "system";
export const THEMES: { theme: Theme; label: string; icon: IconName }[] = [
  { theme: "light", label: "Light", icon: "sun" },
  { theme: "dark", label: "Dark", icon: "moon" },
  { theme: "system", label: "System", icon: "screen" },
];

const KEY = "bloodmark:theme";
const root = document.documentElement;
/** The colour of the browser around the page: the light one, then the dark one. */
const bars = [...document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")];
const colours = bars.map((bar) => bar.content);

export function setTheme(theme: Theme) {
  // Without this, every button fades to its new colour at its own speed.
  const still = Object.assign(document.createElement("style"), { textContent: "* { transition: none !important }" });
  document.head.append(still);
  if (theme === "system") {
    delete root.dataset.theme;
    localStorage.removeItem(KEY);
  } else {
    root.dataset.theme = theme;
    localStorage.setItem(KEY, theme);
  }
  bars.forEach((bar, i) => { bar.content = theme === "system" ? colours[i] : colours[theme === "dark" ? 1 : 0]; });
  show({ theme });
  void root.offsetWidth;
  still.remove();
}
if (root.dataset.theme) setTheme(root.dataset.theme as Theme);
