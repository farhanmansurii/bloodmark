/** A value that React can watch. Every editor on a page has its own. */

import { useSyncExternalStore } from "react";

export class Store<T extends object> {
  now: T;
  #watchers = new Set<() => void>();

  constructor(first: T) {
    this.now = first;
  }
  set(change: Partial<T>) {
    if (Object.entries(change).every(([key, value]) => this.now[key as keyof T] === value)) return;
    this.now = { ...this.now, ...change };
    for (const watcher of this.#watchers) watcher();
  }
  watch = (watcher: () => void) => {
    this.#watchers.add(watcher);
    return () => { this.#watchers.delete(watcher); };
  };
}

export const useStore = <T extends object, R>(store: Store<T>, pick: (now: T) => R): R =>
  useSyncExternalStore(store.watch, () => pick(store.now), () => pick(store.now));
