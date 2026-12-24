/** Sends work to the press, one job at a time, so that what the visitor looks at can go before the rest. */

import { press, type Done, type Job, type Start } from "./press";

type Order = Job extends infer O ? (O extends Job ? Omit<O, "id"> : never) : never;
type Wait = { job: Job; done: (done: Done) => void; fail: (error: Error) => void };

export class Printer {
  #queue: Wait[] = [];
  #now?: Wait;
  #send?: (job: Job) => void;
  #id = 0;

  constructor(start: Start) {
    this.#worker(start).catch(async (error) => {
      console.warn("The pages are printed without a worker.", error);
      const work = await press(start);
      // With a rest between two jobs, so that the page stays quick.
      this.#send = (job) => setTimeout(async () => this.#finish(await work(job)), 24);
    }).then(() => this.#next());
  }
  async #worker(start: Start) {
    const worker = new Worker(new URL("./press.worker.ts", import.meta.url), { type: "module" });
    try {
      await new Promise<void>((done, fail) => {
        worker.onerror = (event) => fail(new Error(event.message || "The worker did not start."));
        worker.onmessage = ({ data }) => (data.ready ? done() : fail(new Error(data.broken)));
        setTimeout(() => fail(new Error("The worker did not answer.")), 12_000);
        worker.postMessage(start);
      });
    } catch (error) {
      worker.terminate();
      throw error;
    }
    worker.onmessage = ({ data }) => this.#finish(data);
    this.#send = (job) => worker.postMessage(job);
  }
  #next() {
    if (this.#now || !this.#send || !this.#queue.length) return;
    this.#now = this.#queue.shift()!;
    this.#send(this.#now.job);
  }
  #finish(done: Done) {
    const one = this.#now!;
    this.#now = undefined;
    this.#next();
    if (done.failed) one.fail(new Error(done.failed));
    else one.done(done);
  }
  ask(order: Order, first = false) {
    return new Promise<Done>((done, fail) => {
      this.#queue[first ? "unshift" : "push"]({ job: { ...order, id: ++this.#id } as Job, done, fail });
      this.#next();
    });
  }
}
