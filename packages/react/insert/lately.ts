/** What people put on their pages last, kept in this browser. */

const KEY = "bloodmark:used";
const MOST = 6;

export function lately(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string").slice(0, MOST) : [];
  } catch {
    // No storage in a private window.
    return [];
  }
}
export function remember(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify([id, ...lately().filter((one) => one !== id)].slice(0, MOST)));
  } catch { /* It only makes the next time quicker. */ }
}
