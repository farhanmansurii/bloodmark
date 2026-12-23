import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// The commands reach into the whole editor. So the test takes them out of a bundle, with a stand-in for the parts of a browser that it touches at the start.
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { outputFiles: [{ text }] } = await build({ entryPoints: [fileURLToPath(new URL("./actions.ts", import.meta.url))], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", loader: { ".css": "empty" }, banner: { js: 'import { createRequire } from "node:module"; const require = createRequire("file:///");' } });
const { ACTIONS, keysOf, pressed, shortcutOf } = await import(`data:text/javascript;base64,${Buffer.from(text).toString("base64")}`);

const twice = (list) => list.filter((one, i) => list.indexOf(one) !== i);
assert.deepEqual(twice(ACTIONS.map(({ id }) => id)), [], "each id is used once");
// "Hide" and "Show" share theirs: only one of them can act.
assert.deepEqual(twice(ACTIONS.flatMap(keysOf)), ["mod+shift+h"], "each key is used once");
assert.deepEqual(ACTIONS.filter(({ words }) => !words?.trim()).map(({ id }) => id), [], "each command has other words that people may type for it");
assert.deepEqual(ACTIONS.flatMap(keysOf).filter((keys) => !/^(mod\+)?(alt\+)?(shift\+)?([a-z\d]+|[^a-z\d\s])$/.test(keys)), [], "keys are written like `pressed` writes them");

const press = (key, held = {}) => pressed({ key, code: "", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...held });
const mod = shortcutOf({ keys: "mod+a" }) === "⌘A" ? { metaKey: true } : { ctrlKey: true };
assert.equal(press("Z", { ...mod, shiftKey: true }), "mod+shift+z");
assert.equal(press("&", { ...mod, shiftKey: true, code: "Digit7" }), "mod+shift+7");
assert.equal(press("©", { ...mod, altKey: true, code: "KeyC" }), "mod+alt+c");
assert.equal(press("?", { shiftKey: true, code: "Slash" }), "?");
assert.equal(press(" "), "space");
console.log(`actions: ${ACTIONS.length} ok`);
