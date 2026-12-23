import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { loadEngine, renderPacked, type Engine } from "./engine";
import { paintPacked } from "./preview.js";
import "./styles.css";

const START = `{
  "version": 1,
  "pages": [{
    "size": "A4",
    "elements": [
      { "type": "rect", "x": 0, "y": 0, "w": 595.28, "h": 841.89, "fill": "#f7f4ee" },
      { "type": "text", "x": 48, "y": 64, "text": "Playground", "font": "Helvetica-Bold", "font_size": 22, "color": "#1c1917", "wrap": false }
    ]
  }]
}`;

function Playground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [json, setJson] = useState(START);
  const [status, setStatus] = useState("Loading engine");

  useEffect(() => {
    let cancelled = false;
    loadEngine("./engine.wasm").then((engine) => {
      if (cancelled) return;
      engineRef.current = engine;
      setStatus("Ready");
    }).catch((err) => setStatus(String(err)));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !canvasRef.current) return;
    try {
      const packed = renderPacked(engine, json);
      paintPacked(canvasRef.current, packed, 0, 96 / 72);
      setStatus("Rendered");
    } catch (err) {
      setStatus("This JSON could not be rendered. Check the document and try again.");
    }
  }, [json, status]);

  return (
    <div className="play">
      <header className="bar">
        <h1>Playground</h1>
        <a href="./">Editor</a>
        <a href="./docs.html">Docs</a>
        <span role="status">{status}</span>
      </header>
      <textarea value={json} onChange={(e) => setJson(e.target.value)} aria-label="Document JSON" spellCheck={false} />
      <canvas ref={canvasRef} aria-label="Preview" />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Playground />);
