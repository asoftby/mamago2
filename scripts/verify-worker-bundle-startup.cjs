/**
 * Exercise the same entrypoint/Node conditions as the deployed worker.
 * A deliberately empty DATABASE_URL forces a controlled exit after imports,
 * before the worker opens database connections or starts scheduled jobs.
 */
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");

const result = spawnSync(process.execPath, [resolve(__dirname, "../dist/worker/index.js")], {
  encoding: "utf8",
  // Never inherit credentials or NODE_OPTIONS (including react-server).
  env: {
    PATH: process.env.PATH,
    NODE_ENV: "production",
    APP_ENV: "test",
    DATABASE_URL: "",
  },
  timeout: 15_000,
});

if (result.error) throw result.error;
const output = result.stdout + result.stderr;
assert.equal(result.signal, null, output);
assert.equal(result.status, 1, output);
assert.match(
  output,
  /\[worker\] fatal error during startup: Error: DATABASE_URL is required for the Operations worker/,
  output,
);
assert.doesNotMatch(output, /This module cannot be imported from a Client Component module/);
console.log("[worker smoke] PASS: built worker reached the expected pre-DB startup guard");
