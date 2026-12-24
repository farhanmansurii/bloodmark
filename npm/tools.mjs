/** Serves the PDF tools on this computer only, with the login of ChatGPT. */

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import { ChatGPT, Trouble } from "./chatgpt.mjs";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".ttf": "font/ttf", ".png": "image/png", ".jpg": "image/jpeg", ".txt": "text/plain; charset=utf-8" };
const SITE = new URL("./dist/site/", import.meta.url);

async function body(request) {
  const parts = [];
  let size = 0;
  for await (const part of request) { size += part.length; if (size > 4e6) throw new Trouble("This PDF has too much text for ChatGPT."); parts.push(part); }
  return JSON.parse(Buffer.concat(parts).toString() || "{}");
}
const escape = (text) => text.replace(/[&<>]/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** `port` 0 takes a free one. */
export async function serveTools({ port = 4747, chatgpt = new ChatGPT() } = {}) {
  const server = createServer(async (request, response) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const send = (status, type, value) => response.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" }).end(value);
    const json = (status, value) => send(status, "application/json", JSON.stringify(value));
    // Another website can point its name to this computer. Then the name in the request is not ours.
    if (`http://${request.headers.host}` !== origin) return send(421, "text/plain", "Open the address that the command shows.");
    try {
      const url = new URL(request.url, origin), path = url.pathname;
      if (path === "/auth/callback") {
        const page = (text) => send(200, TYPES[".html"], `<!doctype html><meta charset="utf-8"><title>Bloodmark</title><body style="font:20px/1.5 system-ui;margin:20vh auto;max-width:26em;padding:0 1em"><p>${escape(text)}</p>`);
        try { await chatgpt.finish(url.searchParams); } catch (error) { if (error instanceof Trouble) return page(error.message); throw error; }
        return page("You are signed in. Close this tab and go back to your PDF.");
      }
      if (path.startsWith("/api/chatgpt")) {
        if (request.method === "GET" && path === "/api/chatgpt") return json(200, await chatgpt.state());
        // Only the page of this server may do something in the name of the user.
        if (request.method !== "POST" || request.headers.origin !== origin) return json(403, { message: "Only the tools page can do this." });
        const given = await body(request);
        switch (path) {
          case "/api/chatgpt/login": return json(200, { url: await chatgpt.start(`${origin}/auth/callback`) });
          case "/api/chatgpt/welcomed": await chatgpt.welcomed(); return json(200, {});
          case "/api/chatgpt/logout": await chatgpt.signOut(); return json(200, {});
          case "/api/chatgpt/blanks": return json(200, { blanks: await chatgpt.findBlanks(given.texts) });
        }
        return json(404, { message: "There is nothing here." });
      }
      if (request.method !== "GET" && request.method !== "HEAD") return send(405, "text/plain", "");
      // `URL` has already taken every `..` out of the path.
      const file = path === "/engine.wasm" ? new URL("./dist/engine.wasm", import.meta.url) : new URL(`.${path === "/" ? "/tools.html" : path}`, SITE);
      if (!file.href.startsWith(new URL("./dist/", import.meta.url).href) || /%2f|%5c/i.test(path)) return send(404, "text/plain", "");
      const found = await readFile(file).catch(() => null);
      return found ? send(200, TYPES[extname(file.pathname)] ?? "application/octet-stream", found) : send(404, "text/plain", "There is nothing here.");
    } catch (error) {
      if (!(error instanceof Trouble)) console.error(error);
      json(error instanceof Trouble ? 409 : 500, { message: error instanceof Trouble ? error.message : "Bloodmark could not do this.", usage: error.usage });
    }
  });
  await new Promise((done, fail) => {
    server.once("error", (error) => error.code === "EADDRINUSE" && port ? server.listen(0, "127.0.0.1", done) : fail(error));
    server.listen(port, "127.0.0.1", done);
  });
  return { server, url: `http://127.0.0.1:${server.address().port}/tools.html` };
}

export function openInBrowser(url) {
  const [command, ...args] = process.platform === "darwin" ? ["open"] : process.platform === "win32" ? ["cmd", "/c", "start", ""] : ["xdg-open"];
  // Without a browser, the address in the terminal is enough.
  spawn(command, [...args, url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}
