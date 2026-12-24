/** The login with ChatGPT against a stand-in for OpenAI. It checks what OpenAI asks for, and what must never happen. */

import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { ChatGPT } from "../npm/chatgpt.mjs";
import { serveTools } from "../npm/tools.mjs";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const seen = { grants: [], asked: [] };
let wrongNonce = false, codeOf = null, fail = null, scope = "openid chatgpt.tokens.use.direct";
const openai = createServer(async (request, response) => {
  const parts = [];
  for await (const part of request) parts.push(part);
  const body = Buffer.concat(parts).toString(), json = (value, status = 200) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  const path = new URL(request.url, "http://x").pathname;
  if (path === "/.well-known/jwks.json") return json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1" }] });
  if (path === "/.well-known/openid-configuration") return json({ revocation_endpoint: `${base}/revoke` });
  if (path === "/revoke") { seen.revoked = new URLSearchParams(body).get("token"); return response.end(); }
  if (path === "/api/accounts/oauth/token") {
    const form = Object.fromEntries(new URLSearchParams(body));
    seen.grants.push(form);
    if (form.grant_type === "authorization_code" && createHash("sha256").update(form.code_verifier).digest("base64url") !== codeOf.challenge) return json({ error: "invalid_grant" }, 400);
    const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const text = `${part({ alg: "RS256", kid: "k1" })}.${part({ iss: base, aud: "oaiapp_1", sub: "user-1", email: "a@example.com", exp: Date.now() / 1000 + 600, nonce: wrongNonce ? "x" : codeOf.nonce })}`;
    return json({ access_token: `access-${seen.grants.length}`, refresh_token: `refresh-${seen.grants.length}`, id_token: `${text}.${sign("sha256", Buffer.from(text), privateKey).toString("base64url")}`, expires_in: 3600, scope });
  }
  if (path === "/v1/models") return json({ models: [{ slug: "hidden", visibility: "hide" }, { slug: "good", visibility: "list" }] });
  seen.asked.push({ key: request.headers.authorization, ...JSON.parse(body) });
  if (fail) return json({ error: { code: fail } }, 429);
  const event = (value) => `event: ${value.type}\ndata: ${JSON.stringify(value)}\n\n`;
  const answer = event({ type: "response.output_text.delta", delta: 'Here: {"blanks":[{"id":"t1","value":"4 May ü","name":"date"}' }) + event({ type: "response.output_text.delta", delta: ',{"id":2}]}' }) + event({ type: "response.completed" });
  // A character and an event can come in two halves.
  const bytes = Buffer.from(answer), half = bytes.indexOf(0xc3) + 1;
  response.write(bytes.subarray(0, half));
  setTimeout(() => response.end(bytes.subarray(half)), 20);
});
await new Promise((done) => openai.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${openai.address().port}`;
const file = join(mkdtempSync(join(tmpdir(), "bloodmark-login-")), "bloodmark", "chatgpt.json");
const chatgpt = new ChatGPT({ file, auth: base, api: `${base}/v1` });
const { server, url } = await serveTools({ port: 0, chatgpt }), origin = new URL(url).origin;
after(() => { server.close(); openai.close(); server.closeAllConnections(); openai.closeAllConnections(); });

const get = (path) => fetch(origin + path).then((answer) => answer.text());
const post = async (path, body = {}, headers = { Origin: origin }) => { const answer = await fetch(`${origin}/api/chatgpt${path}`, { method: "POST", body: JSON.stringify(body), headers }); return { status: answer.status, ...await answer.json() }; };
const login = async (change = {}) => {
  const { url } = await post("/login"), query = Object.fromEntries(new URL(url).searchParams);
  codeOf = { challenge: query.code_challenge, nonce: query.nonce };
  return { query, page: await get(`/auth/callback?${new URLSearchParams({ code: "c", state: query.state, client_id: "oaiapp_1", ...change })}`) };
};

test("nobody else can use the login", async () => {
  assert.equal((await post("/login", {}, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/login", {}, {})).status, 403);
  assert.match((await login({ state: "x" })).page, /too old/);
  wrongNonce = true;
  assert.match((await login()).page, /could not be verified/);
  wrongNonce = false;
  scope = "openid";
  assert.match((await login()).page, /not allowed/);
  scope = "openid chatgpt.tokens.use.direct";
  assert.match((await login({ error: "access_denied" })).page, /did not allow/);
  assert.equal(JSON.parse(await get("/api/chatgpt")).signedIn, false);
});

test("signs in, asks, renews the key once, and signs out", async () => {
  const { query, page } = await login();
  assert.match(page, /You are signed in/);
  assert.deepEqual([query.client_id, query.agent_name_hint, query.redirect_uri, query.resource], ["dynamic_agent_client", "Bloodmark", `${origin}/auth/callback`, `${base}/v1`]);
  assert.match(query.ext_agent_host_id, /^urn:uuid:/);
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  const state = await get("/api/chatgpt");
  assert.deepEqual(JSON.parse(state), { signedIn: true, email: "a@example.com", welcome: true });
  assert.doesNotMatch(state, /access|refresh/);

  assert.deepEqual((await post("/blanks", { texts: [{ id: "t1", text: "Due 4 May ü" }] })).blanks, [{ id: "t1", value: "4 May ü", name: "date" }]);
  const { key, model, store, stream } = seen.asked[0];
  assert.deepEqual([model, store, stream], ["good", false, true]);
  assert.match(key, /^Bearer access-/);

  chatgpt.record.until = 0;
  const before = seen.grants.length;
  await Promise.all([post("/blanks", { texts: [] }), post("/blanks", { texts: [] })]);
  assert.equal(seen.grants.length, before + 1);
  assert.deepEqual([seen.grants.at(-1).grant_type, seen.grants.at(-1).client_id], ["refresh_token", "oaiapp_1"]);

  fail = "subscription_sharing_usage_limit_exceeded";
  assert.equal((await post("/blanks", { texts: [] })).usage, true);
  await post("/logout");
  assert.equal(seen.revoked, `refresh-${before + 1}`);
  assert.doesNotMatch(readFileSync(file, "utf8"), /access-|refresh-/);
  // The next login keeps the registration.
  assert.equal(new URL((await post("/login")).url).searchParams.get("client_id"), "oaiapp_1");
});
