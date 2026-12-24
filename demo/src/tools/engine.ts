import type { Jobs } from "./engine.worker";

const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module", name: document.baseURI });
const waiting = new Map<number, { done: (value: any) => void; fail: (error: Error) => void }>();
let count = 0;

worker.onmessage = ({ data: { id, value, failed } }) => {
  const own = waiting.get(id);
  waiting.delete(id);
  if (failed) own?.fail(new Error(failed));
  else own?.done(value);
};
worker.onerror = (event) => {
  for (const { fail } of waiting.values()) fail(new Error(event.message || "The engine did not start."));
  waiting.clear();
};

type Rest<T> = T extends (engine: any, ...args: infer A) => any ? A : never;
export function run<K extends keyof Jobs>(name: K, ...args: Rest<Jobs[K]>): Promise<ReturnType<Jobs[K]>> {
  count += 1;
  const id = count;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail });
    worker.postMessage({ id, name, args });
  });
}
