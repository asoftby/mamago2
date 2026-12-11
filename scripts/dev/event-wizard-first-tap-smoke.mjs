// Browser regression for #1494. Node 22 + installed Chrome/Chromium.
// Run from this worktree:
//   sh scripts/git/gate-env.sh node scripts/dev/event-wizard-first-tap-smoke.mjs
// Optional CHROME_BIN and WIZARD_SMOKE_PORT (default 3001).
// Only the disposable gate database is accepted. No publication is saved.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import net from "node:net";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const port = Number(process.env.WIZARD_SMOKE_PORT || 3001);
const base = "http://127.0.0.1:" + port;
const chromeBin = process.env.CHROME_BIN || (
  process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : "/usr/bin/chromium"
);
const prisma = new PrismaClient();
let dir, app, browser, ws;

async function waitFor(probe, description, attempts = 120) {
  for (let i = 0; i < attempts; i++) {
    try {
      const result = await probe();
      if (result) return result;
    } catch { /* The browser/server may not be ready yet. */ }
    await sleep(500);
  }
  throw new Error("Timed out: " + description);
}

async function main() {
  assert.match(process.env.DATABASE_URL || "", /^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/gate$/,
    "Run with the disposable database created by gate-env.sh");
  for (const file of [".env", ".env.local", ".env.development", ".env.development.local"]) {
    assert.ok(!fs.existsSync(file), "Use a clean worktree without local integration env files");
  }
  assert.ok(fs.existsSync(chromeBin), "Set CHROME_BIN to an installed Chromium browser");
  assert.ok(Number.isInteger(port) && port > 1024 && port < 65536);
  // Never reuse an already-running application on this port.
  const portCheck = net.createServer();
  await new Promise((resolve, reject) => {
    portCheck.once("error", reject);
    portCheck.listen(port, "127.0.0.1", resolve);
  });
  await new Promise((resolve) => portCheck.close(resolve));

  dir = fs.mkdtempSync(path.join(os.tmpdir(), "mg-wizard-smoke-"));
  const email = "wizard-smoke-" + crypto.randomUUID() + "@example.invalid";
  const password = crypto.randomBytes(24).toString("hex");
  await prisma.user.create({
    data: {
      email, passwordHash: await bcrypt.hash(password, 10),
      role: "ADMIN", status: "ACTIVE", emailVerifiedAt: new Date(),
      displayName: "Synthetic wizard smoke test",
    },
  });
  await prisma.$disconnect();

  const log = fs.openSync(path.join(dir, "next.log"), "w");
  // Explicit local configuration; do not inherit real integration credentials.
  const env = Object.fromEntries(
    ["HOME", "PATH", "USER", "TMPDIR", "LANG", "SHELL", "DATABASE_URL", "NODE_OPTIONS"]
      .filter((key) => process.env[key] !== undefined)
      .map((key) => [key, process.env[key]])
  );
  Object.assign(env, {
    APP_ENV: "local", NEXT_PUBLIC_APP_URL: base, APP_PUBLIC_URL: base,
    SITE_INDEXING_ENABLED: "false", EMAIL_ENABLED: "false", FORCE_SMS: "false",
    NEXT_TELEMETRY_DISABLED: "1",
  });
  app = spawn("pnpm", ["exec", "next", "dev", "--webpack", "-H", "127.0.0.1", "-p", String(port)],
    { env, stdio: ["ignore", log, log], detached: true });
  fs.closeSync(log);
  await waitFor(async () => (await fetch(base + "/api/health", { signal: AbortSignal.timeout(3000) })).ok,
    "local application");
  const login = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(90000),
  });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).user?.role, "ADMIN");
  const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0])
    .find((c) => c.startsWith("mg_dev_session="));
  assert.ok(cookie, "Local session cookie expected");

  // Test actual server HTML, before the browser has run any JavaScript.
  const ssr = await fetch(base + "/editor/event/new", {
    headers: { cookie }, signal: AbortSignal.timeout(120000),
  });
  assert.equal(ssr.status, 200);
  const html = await ssr.text();
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) || [];
  const loadingButtons = buttons.filter((button) => button.includes("Загрузка…"));
  assert.equal(loadingButtons.length, 2, "Both responsive Continue variants must signal loading");
  for (const button of loadingButtons) {
    assert.match(button.split(">")[0], /\bdisabled(?:=|\s|$)/, "Pre-hydration Continue must be disabled");
  }
  console.log("SSR: loading label and disabled Continue — PASS");

  const profile = path.join(dir, "chrome");
  fs.mkdirSync(profile);
  browser = spawn(chromeBin, [
    "--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile,
    "--disable-background-networking", "--no-first-run", "about:blank",
  ], { stdio: "ignore" });
  const debugPortFile = path.join(profile, "DevToolsActivePort");
  await waitFor(() => fs.existsSync(debugPortFile), "Chromium debugging socket");
  const debugPort = fs.readFileSync(debugPortFile, "utf8").split("\n")[0];
  const pages = await (await fetch("http://127.0.0.1:" + debugPort + "/json/list")).json();
  ws = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!pending.has(message.id)) return;
    const [resolve, reject] = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, [resolve, reject]);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const reply = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (reply.exceptionDetails) throw new Error("Browser evaluation failed");
    return reply.result.value;
  };
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
  });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await send("Network.setCookie", {
    url: base, name: "mg_dev_session", value: cookie.slice("mg_dev_session=".length), httpOnly: true,
  });
  await send("Page.navigate", { url: base + "/editor/event/new" });
  const next = "[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Далее'&&x.offsetWidth>0&&!x.disabled)";
  await waitFor(() => evaluate("!!(" + next + ")"), "hydrated Continue");
  const step = () => evaluate("Number(document.body.innerText.match(/Шаг\\s*(\\d+)\\s*из\\s*\\d+/i)?.[1])");
  const total = await evaluate("Number(document.body.innerText.match(/Шаг\\s*\\d+\\s*из\\s*(\\d+)/i)?.[1])");
  assert.ok(total >= 2 && total <= 20, "Expected real wizard progress");
  const field = "[...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]')].find(x=>x.offsetWidth>0&&!x.disabled&&!x.readOnly)";
  for (let before = 1; before < total; before++) {
    assert.equal(await step(), before);
    const focused = await evaluate("(()=>{const x=" + field + ";if(!x)return false;x.focus();return document.activeElement===x})()");
    const [x, y] = await evaluate("(()=>{const b=" + next + ";const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()");
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await waitFor(async () => (await step()) === before + 1, "single tap on step " + before, 8);
    assert.equal(await step(), before + 1, "One tap must advance exactly one step");
    console.log("Step " + before + " -> " + (before + 1) + " — PASS (focused: " + focused + ")");
    await sleep(400);
  }
  console.log("PASS: actual wizard, no publication/save action used");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (ws) ws.close();
  if (browser) browser.kill();
  if (app) {
    try { process.kill(-app.pid, "SIGTERM"); } catch { /* Already stopped. */ }
  }
  await prisma.$disconnect().catch(() => {});
  if (dir) {
    await sleep(1000);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
