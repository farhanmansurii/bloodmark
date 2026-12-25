/** Runs before every page of the desktop app. A window of an app has no downloads and no tabs, so files go to the Downloads folder and links to the browser. */
(() => {
  const app = window.__TAURI_INTERNALS__;
  if (!app || window !== window.top) return;
  /** Where the files are that were saved, by their address in the page. */
  const saved = new Map();
  const wrong = (error) => window.alert(`Bloodmark could not do that. ${error?.message ?? error}`);

  /** Gives the bytes to the app. The name stands before them, because a header takes no "é". */
  async function keep(address, name, folder) {
    const content = new Uint8Array(await (await fetch(address)).arrayBuffer()), title = new TextEncoder().encode(name), all = new Uint8Array(title.length + content.length);
    all.set(title);
    all.set(content, title.length);
    return app.invoke("keep_file", all, { headers: { "name-length": String(title.length), folder } });
  }
  function open(address) {
    const url = new URL(address, location.href);
    if (/^(?:https?|mailto|tel):$/.test(url.protocol) && url.origin !== location.origin) return app.invoke("open_link", { link: url.href }).catch(wrong);
    if (url.protocol !== "blob:") return void location.assign(url);
    const file = saved.get(url.href) ?? keep(url.href, "Bloodmark.pdf", "temp");
    return file.then((path) => app.invoke("open_file", { path })).catch(wrong);
  }
  /** True when the app takes care of this link. */
  function take(link) {
    if (!link.href) return false;
    if (link.hasAttribute("download")) {
      const { href } = link, file = keep(href, link.download || href.split("/").at(-1), "downloads");
      saved.set(href, file);
      file.catch(wrong);
      return true;
    }
    if (link.target !== "_blank" && (link.origin === location.origin || link.protocol === "blob:")) return false;
    open(link.href);
    return true;
  }

  // A link that a script makes is in no page, so its click reaches no listener.
  const { click } = HTMLAnchorElement.prototype;
  HTMLAnchorElement.prototype.click = function () { if (this.isConnected || !take(this)) click.call(this); };
  window.addEventListener("click", (event) => {
    const link = event.target instanceof Element && event.target.closest("a[href]");
    if (link && !event.defaultPrevented && event.button === 0 && take(link)) event.preventDefault();
  });
  window.open = (address = "") => { if (address && address !== "about:blank") open(String(address)); return null; };
})();
