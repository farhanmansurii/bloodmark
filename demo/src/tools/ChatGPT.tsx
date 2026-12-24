/** Lets people use their ChatGPT plan to find and name the blanks. OpenAI allows that login only for a program on the computer of the user, so it needs `npx bloodmark tools`. */

import { useEffect, useState } from "react";
import { makeTemplate, placeBlanks, type Blank, type Words } from "@bloodmark/core";
import { Button, toast } from "@bloodmark/react/ui";

type State = { signedIn: boolean; email?: string; welcome?: boolean };
const LOCAL = location.hostname === "127.0.0.1";
const ask = async (path: string, body?: object) => {
  const answer = await fetch(`/api/chatgpt${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  if (!answer.headers.get("Content-Type")?.includes("json")) throw new Error("There is no local Bloodmark here.");
  const value = await answer.json();
  if (!answer.ok) throw Object.assign(new Error(value.message), { usage: value.usage });
  return value;
};

export function ChatGPT({ texts, document, onFound }: { texts: Words[]; document: object; onFound: (blanks: Blank[]) => void }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => ask("").then(setState, () => setState(null));
  useEffect(() => {
    if (!LOCAL) return;
    void refresh();
    // The login happens in another tab.
    addEventListener("focus", refresh);
    return () => removeEventListener("focus", refresh);
  }, []);

  if (!state) return (
    <details className="tl-ai">
      <summary>Use your ChatGPT plan to name them</summary>
      <p>OpenAI allows this only for a program on your own computer. Run this command, and the same page opens there:</p>
      <code>npx bloodmark tools</code>
    </details>
  );
  const signIn = async () => {
    // The tab opens at the click. Later the browser would block it.
    const tab = window.open("about:blank");
    try {
      const { url } = await ask("/login", {});
      if (tab) tab.location.href = url;
      else toast("Your browser blocked the login tab", { action: { label: "Open it", run: () => window.open(url) } });
    } catch (error) {
      tab?.close();
      toast("The login did not start", { tone: "problem", note: (error as Error).message });
    }
  };
  const find = async () => {
    setBusy(true);
    try {
      const { blanks } = await ask("/blanks", { texts: texts.map(({ id, page, text, x, y }) => ({ id, page, text, x: Math.round(x), y: Math.round(y) })) });
      const found = placeBlanks(document, blanks), { left } = makeTemplate(document, found);
      const good = found.filter((blank) => !left.includes(blank));
      if (!good.length) throw new Error("It found nothing that changes.");
      onFound(good);
    } catch (error) {
      const { message, usage } = error as Error & { usage?: boolean };
      toast("ChatGPT could not help", { tone: "problem", note: message, action: usage ? { label: "Manage usage", run: () => window.open("https://chatgpt.com/settings/usage") } : undefined });
      void refresh();
    }
    setBusy(false);
  };
  if (!state.signedIn) return (
    <div className="tl-ai">
      <p>ChatGPT can find and name the blanks. It uses the plan that you already have.</p>
      <Button onClick={signIn}>Continue with ChatGPT</Button>
    </div>
  );
  return (
    <div className="tl-ai">
      {state.welcome && <p><strong>You're using your ChatGPT plan.</strong> What you ask here counts as usage of your plan. <Button size="s" onClick={() => ask("/welcomed", {}).then(refresh)}>Got it</Button></p>}
      <p>This sends the words of this PDF to OpenAI, and no pictures or file.</p>
      <Button busy={busy} disabled={busy} onClick={find}>{busy ? "ChatGPT is reading" : "Find the blanks with ChatGPT"}</Button>
      <small>Using ChatGPT plan{state.email && ` of ${state.email}`}. <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Manage usage</a> <button type="button" onClick={() => ask("/logout", {}).then(refresh, refresh)}>Sign out</button></small>
    </div>
  );
}
