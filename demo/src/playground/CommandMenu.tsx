import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Dialog, Icon } from "@bloodmark/react/ui";
import "./commands.css";
import { commands, onShortcut, type Command } from "./commands";
import { search } from "./fuzzy";
import { look, show, useView } from "./view";

const close = () => { if (look().window === "commands") show({ window: null }); };

function List() {
  const id = useId();
  const all = useMemo(commands, []);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const found = query.trim() ? search(all, query) : all.filter((one) => !one.hidden);

  function run(command?: Command) {
    if (!command) return;
    // Close first: a closing window gives the focus back, and the command may move it on.
    flushSync(close);
    void command.run();
  }
  function move(to: number) {
    const next = (to + found.length) % found.length;
    setAt(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Enter") run(found[at]);
    else if (found.length) move(at + (event.key === "ArrowDown" ? 1 : -1));
  }

  return (
    <div className="pg-commands">
      <label className="pg-ask">
        <Icon name="search" />
        <input
          role="combobox" aria-label="Search the commands" aria-expanded="true" aria-controls={id} aria-activedescendant={found.length ? `${id}-${at}` : undefined}
          placeholder="What do you want to do?" value={query} spellCheck={false} autoComplete="off" autoCapitalize="off" enterKeyHint="go"
          onChange={(e) => { setQuery(e.target.value); setAt(0); }} onKeyDown={onKeyDown}
        />
      </label>
      {/* A new search starts at the top of a new list. */}
      <ul key={query} id={id} role="listbox" aria-label="Commands">
        {found.map((command, i) => (
          <li key={i} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => run(command)}>
            <Icon name={command.icon} /><span>{command.label}</span>{command.shortcut && <kbd className="bm-kbd">{command.shortcut}</kbd>}
          </li>
        ))}
      </ul>
      {!found.length && <p role="status">Nothing fits "{query.trim()}". Try "page", "zoom" or "export".</p>}
    </div>
  );
}

export function CommandMenu() {
  const open = useView((v) => v.window === "commands");
  useEffect(() => {
    // First in line, before a text field sees the keys.
    addEventListener("keydown", onShortcut, true);
    return () => removeEventListener("keydown", onShortcut, true);
  }, []);
  return <Dialog open={open} onClose={close} title="Commands" instant head={null}>{open && <List />}</Dialog>;
}
