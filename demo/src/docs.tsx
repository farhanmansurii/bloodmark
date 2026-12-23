import { createRoot } from "react-dom/client";
import "./styles.css";

function Docs() {
  return (
    <article className="docs">
      <p><a href="./">Editor</a> · <a href="./playground.html">Playground</a></p>
      <h1>A4 page engine</h1>
      <p>JSON is the public document. The Blood engine lays it out once, writes PDF 1.7, and paints the same display list on canvas. The editor mutates that JSON only through serializable commands.</p>
      <h2>Packages</h2>
      <ul>
        <li><code>@render/core</code> loads the WASM engine and recovers JSON from PDFs.</li>
        <li><code>@render/schema</code> is the Zod source of truth. JSON Schema is generated from it.</li>
        <li><code>@render/editor</code> is the headless command, selection, mention, and constraint API.</li>
        <li><code>@render/react</code> exports <code>&lt;Editor /&gt;</code>, hooks, controlled mode, and theme tokens.</li>
        <li><code>@render/elements</code> registers the <code>&lt;page-editor&gt;</code> custom element.</li>
        <li><code>@render/cli</code> and <code>@render/node</code> call the native binary.</li>
      </ul>
      <h2>Mentions</h2>
      <p>Triggers are <code>@</code>, <code>#</code>, and <code>{"{{"}</code>. The host supplies suggestions. Insert, click, hover, and remove each have a callback. Actions live in a registry plugins can extend.</p>
      <h2>Constraints</h2>
      <p>Elements may set <code>locked</code>, <code>selectable</code>, <code>min_w</code>, <code>min_h</code>, <code>max_w</code>, <code>max_h</code>, and <code>keep_inside</code>. Pages may list <code>locked_regions</code>. <code>canTransform</code> can veto a move, resize, rotate, or delete.</p>
      <h2>PDF to JSON</h2>
      <p>Generated PDFs embed the rendered document under <code>/A4JSON</code>. <code>pdfToJson</code> reads that stream. <code>pdfToJsonBestEffort</code> falls back to positioned text from a digital PDF.</p>
      <h2>Editor SDK</h2>
      <pre>{`import { Editor } from "@render/react";

<Editor
  document={doc}
  onChange={setDoc}
  mentionProvider={search}
  theme={{ accent: "#0f6e56" }}
/>`}</pre>
    </article>
  );
}

createRoot(document.getElementById("root")!).render(<Docs />);
