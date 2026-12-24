import { Fragment, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Button, Icon, IconButton, Mark, Toaster, Tooltips } from "@bloodmark/react/ui";
import "@bloodmark/react/ui/ui.css";
import "./docs.css";
import guide from "../../docs/agent-guide.md?raw";
import sdk from "../../docs/sdk.md?raw";
import format from "../../FORMAT.md?raw";
import { readInline, readMarkdown, type Block } from "./markdown";

const PAGES = [
  { id: "guide", name: "Guide", source: guide },
  { id: "format", name: "Format", source: format },
  { id: "app", name: "In your app", source: sdk },
].map((page) => ({ ...page, blocks: readMarkdown(page.source) }));
type Page = (typeof PAGES)[number];

/** `#format/tables` is the heading "Tables" on the page "Format". */
const place = () => location.hash.slice(1).split("/");

function useCopied(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false);
  return [copied, (text) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  }];
}

function Inline({ text }: { text: string }) {
  return readInline(text).map((piece, i) => {
    if (piece.kind === "code") return <code key={i}>{piece.text}</code>;
    if (piece.kind === "strong") return <strong key={i}>{piece.text}</strong>;
    if (piece.kind === "link") return <a key={i} href={piece.href}>{piece.text}</a>;
    return <Fragment key={i}>{piece.text}</Fragment>;
  });
}

function Code({ text }: { text: string }) {
  const [copied, copy] = useCopied();
  return (
    <div className="docs-code">
      <pre tabIndex={0}><code>{text}</code></pre>
      <IconButton label={copied ? "Copied" : "Copy"} icon={copied ? "check" : "copy"} size="s" onClick={() => copy(text)} />
    </div>
  );
}

function Blocks({ blocks, page }: { blocks: Block[]; page: string }): ReactNode {
  return blocks.map((block, i) => {
    switch (block.kind) {
      case "heading": {
        const Tag = `h${block.level}` as "h1" | "h2" | "h3" | "h4";
        return <Tag key={i} id={`${page}/${block.id}`}><Inline text={block.text} /></Tag>;
      }
      case "text": return <p key={i}><Inline text={block.text} /></p>;
      case "quote": return <p key={i} className="docs-lead"><Inline text={block.text} /></p>;
      case "code": return <Code key={i} text={block.text} />;
      case "list": {
        const Tag = block.ordered ? "ol" : "ul";
        return <Tag key={i}>{block.items.map((item, n) => <li key={n}><Blocks blocks={item} page={page} /></li>)}</Tag>;
      }
      case "table": return (
        <div key={i} className="docs-table" tabIndex={0} role="region" aria-label={block.head.join(", ")}>
          <table>
            <thead><tr>{block.head.map((cell, n) => <th key={n} scope="col"><Inline text={cell} /></th>)}</tr></thead>
            <tbody>{block.rows.map((row, r) => <tr key={r}>{row.map((cell, n) => <td key={n}><Inline text={cell} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
  });
}

/** The heading that is being read, for the list on the left. */
function useReading(page: Page): string {
  const [reading, setReading] = useState("");
  useEffect(() => {
    const headings = [...document.querySelectorAll<HTMLElement>("article h2")];
    const watch = new IntersectionObserver(() => {
      const above = headings.filter((heading) => heading.getBoundingClientRect().top < 140);
      setReading(above.at(-1)?.id ?? "");
    }, { rootMargin: "0px 0px -80% 0px", threshold: [0, 1] });
    for (const heading of headings) watch.observe(heading);
    return () => watch.disconnect();
  }, [page]);
  return reading;
}

function Docs() {
  const [[id], setPlace] = useState(place);
  const page = PAGES.find((p) => p.id === id) ?? PAGES[0];
  const reading = useReading(page);
  const [copied, copy] = useCopied();

  useEffect(() => {
    const moved = () => setPlace(place());
    addEventListener("hashchange", moved);
    return () => removeEventListener("hashchange", moved);
  }, []);
  useEffect(() => {
    document.title = `${page.name} | Bloodmark`;
    const target = document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView();
    else scrollTo(0, 0);
  }, [page]);

  return (
    <>
      <header className="docs-bar">
        <a className="docs-home" href="./"><Mark /><span>Bloodmark</span></a>
        <nav aria-label="Documents">
          {PAGES.map((p) => <a key={p.id} className="bm-btn" data-kind="ghost" href={`#${p.id}`} aria-current={p === page ? "page" : undefined} data-on={p === page || undefined}>{p.name}</a>)}
        </nav>
        <a className="bm-btn docs-open" data-kind="secondary" href="./playground.html">Open the playground</a>
      </header>
      <div className="docs">
        <nav className="docs-list" aria-label="On this page">
          {page.blocks.map((block) => block.kind === "heading" && block.level === 2 && (
            <a key={block.id} href={`#${page.id}/${block.id}`} aria-current={reading === `${page.id}/${block.id}` ? "location" : undefined}>{block.text}</a>
          ))}
        </nav>
        <main>
          <article key={page.id}>
            {page.id === "guide" && (
              <div className="docs-actions">
                <a className="bm-btn" data-kind="ghost" href="./llms.txt">Plain text</a>
                <Button kind="primary" onClick={() => copy(page.source)}><Icon name={copied ? "check" : "copy"} />{copied ? "Copied" : "Copy for your agent"}</Button>
              </div>
            )}
            <Blocks blocks={page.blocks} page={page.id} />
          </article>
        </main>
      </div>
      <Tooltips />
      <Toaster />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Docs />);
