/** What is wrong, in words, at the foot of the panel. A click leads to the place. */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { mapJson, type Problem } from "@bloodmark/core";
import { Button, Icon } from "@bloodmark/react/ui";
import { clicked } from "./Code";
import { CopyButton } from "./CodeEditor";
import { useTyped } from "./data";
import { chooseFor } from "./files";
import { errorsIn, goToProblem } from "./problems";
import { get, set, useStore } from "./store";
import { capital, label, singular } from "./values";

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
function countOf(problems: Problem[]): string {
  const errors = errorsIn(problems).length;
  const warnings = problems.length - errors;
  return [errors && many(errors, "error"), warnings && many(warnings, "warning")].filter(Boolean).join(" and ");
}

/** New problems wait until the typing pauses. A half-typed word is not worth a warning. */
function useCalm(now: Problem[]): Problem[] {
  const [shown, setShown] = useState(now);
  useEffect(() => {
    if (!now.length) return setShown(now);
    const timer = setTimeout(() => setShown(now), 450);
    return () => clearTimeout(timer);
  }, [now]);
  return shown;
}

/** `lines[2].rate` in words: "Rate, line 3". */
function inWords(path: string): string {
  const [last, ...parents] = path.match(/[^.[\]]+|\[\d+\]/g)!.reverse();
  const name = (step: string, before: string, other?: string) => (step[0] === "[" ? `${singular(before, other)} ${Number(step.slice(1, -1)) + 1}` : label(step));
  const words = [name(last, parents[0]), parents[0] && name(parents[0], parents[1], "row")].filter(Boolean) as string[];
  return capital(words.join(", "));
}

function placeOf({ in: file, path, line }: Problem, form: boolean): string {
  if (file === "data" && form && path) return inWords(path);
  const name = file === "data" ? "Data" : "Template";
  return line ? `${name}, line ${line}` : name;
}

export function showProblem(problem: Problem) {
  clicked.problem = problem;
  if (problem.in === "data") set({ dataView: problem.code === "not_a_number" || (get().dataView === "form" && problem.path) ? "form" : "json" });
  goToProblem(problem);
}

/** The name of the file that is not there: the text at the path of the problem. */
function missingFile({ code, in: file, path }: Problem): string | null {
  if (code !== "missing_file") return null;
  const text = get()[file];
  const spot = mapJson(text).get(path);
  try {
    const value = JSON.parse(text.slice(spot!.start, spot!.end));
    const name = typeof value === "string" ? value : value.src ?? value.asset;
    return typeof name === "string" ? name : null;
  } catch {
    return null;
  }
}

/** Everything that someone, or an AI agent, needs to repair the files. */
function forAgent(problems: Problem[]): string {
  const part = (file: Problem["in"]) => {
    const own = problems.filter((problem) => problem.in === file);
    if (!own.length) return [];
    const lines = own.map(({ level, message, hint, path, line, column }, i) => {
      const place = [line && `line ${line}${column ? `, column ${column}` : ""}`, path && `path ${path}`].filter(Boolean).join(", ");
      return `${i + 1}. ${level === "error" ? "Error" : "Warning"}${place ? ` at ${place}` : ""}\n   ${message}${hint ? `\n   ${hint}` : ""}`;
    });
    return [`In the ${file} (${file}.json):\n${lines.join("\n")}`];
  };
  return [`Bloodmark found ${countOf(problems)}. Please fix the JSON files.`, ...part("template"), ...part("data"), `The format is explained at ${new URL("llms.txt", document.baseURI).href}`].join("\n\n");
}

export function ProblemList() {
  const found = useStore((s) => s.problems);
  const typed = useTyped();
  // What stops the pages comes first.
  const problems = useCalm(useMemo(() => [...found, ...typed].sort((a, b) => Number(a.level !== "error") - Number(b.level !== "error")), [found, typed]));
  const stale = useStore((s) => s.stale);
  const ready = useStore((s) => s.ready);
  const pages = useStore((s) => s.picture?.pages.length ?? 0);
  const form = useStore((s) => s.dataView === "form");
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  if (!problems.length) {
    // The next mistake must not push the text away while someone types.
    if (open) setOpen(false);
    return <p className="pg-status" role="status">{ready && <><Icon name="check" /><span>No problems</span><span className="pg-pages">{many(pages, "page")}</span></>}</p>;
  }
  const level = errorsIn(problems).length ? "error" : "warning";
  function toggle(byKey: boolean) {
    flushSync(() => setOpen(!open));
    // The list lies above the bar, so the next Tab would miss it.
    if (byKey && !open) list.current!.querySelector("button")!.focus();
  }
  return (
    <>
      {open && (
        <div className="pg-problems" id={id} onKeyDown={(e) => { if (e.key === "Escape") { setOpen(false); bar.current!.focus(); } }}>
          <div className="pg-problems-head">
            <p>{stale ? "The page shows the last good version." : "The page is up to date."}</p>
            <CopyButton text={forAgent(problems)} label="Copy for an agent" />
          </div>
          <ul ref={list}>
            {problems.map((problem, i) => {
              const file = missingFile(problem);
              return (
                <li key={i}>
                  <button type="button" className="pg-problem" data-level={problem.level} onClick={() => showProblem(problem)}>
                    <Icon name={problem.level === "error" ? "problem" : "warning"} />
                    <span>{problem.message}{problem.hint && <small>{problem.hint}</small>}</span>
                    <small>{placeOf(problem, form)}</small>
                  </button>
                  {file && <Button size="s" onClick={() => void chooseFor(file)}>Add file</Button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <button ref={bar} type="button" className="pg-status" data-level={level} aria-expanded={open} aria-controls={open ? id : undefined} onClick={(e) => toggle(!e.detail)}>
        <Icon name={level === "error" ? "problem" : "warning"} />
        <b role="status">{countOf(problems)}</b>
        <span>{!open && problems[0].message}</span>
        <Icon name="down" />
      </button>
    </>
  );
}
