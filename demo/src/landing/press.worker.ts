import { press, type Job, type Start } from "./press";

let ready: ReturnType<typeof press>;
self.onmessage = async ({ data }: MessageEvent<Start | Job>) => {
  if ("engine" in data) {
    ready = press(data);
    return void ready.then(() => self.postMessage({ ready: true }), (error) => self.postMessage({ broken: String(error) }));
  }
  const done = await (await ready)(data), move = [done.sheet, ...(done.faces ?? []), done.pdf?.buffer].filter((one) => one && !("getContext" in one)) as Transferable[];
  self.postMessage(done, { transfer: move });
};
