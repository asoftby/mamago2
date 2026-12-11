import assert from "node:assert/strict";
import { test } from "node:test";
import {
  invalidateProfileChildren, loadProfileChildren, PROFILE_CHILDREN_REUSE_MS,
} from "./profileChildrenRequest";

function countingFetcher(status = 200) {
  const calls: string[] = [];
  const fetcher = async (input: string) => {
    calls.push(input);
    return new Response(JSON.stringify({ children: [{ id: "c1", name: "Аня" }] }), { status });
  };
  return { calls, fetcher };
}

test("one account gets one /api/children request per screen", async () => {
  invalidateProfileChildren();
  const { calls, fetcher } = countingFetcher();
  const [a, b] = await Promise.all([
    loadProfileChildren("u1", fetcher, 1_000), loadProfileChildren("u1", fetcher, 1_100),
  ]);
  assert.equal(calls.length, 1);
  assert.deepEqual(a, b);
  assert.equal(a.loggedIn, true);
  assert.equal(a.children.length, 1);
});

test("another account, an expired result or a write asks again", async () => {
  invalidateProfileChildren();
  const { calls, fetcher } = countingFetcher();
  await loadProfileChildren("u1", fetcher, 1_000);
  await loadProfileChildren("u2", fetcher, 1_000);
  await loadProfileChildren("u2", fetcher, 1_000 + PROFILE_CHILDREN_REUSE_MS);
  invalidateProfileChildren();
  await loadProfileChildren("u2", fetcher, 1_000 + PROFILE_CHILDREN_REUSE_MS);
  assert.equal(calls.length, 4);
});

test("a guest reads as logged out, a network error is not remembered", async () => {
  invalidateProfileChildren();
  const guest = countingFetcher(401);
  assert.deepEqual(await loadProfileChildren("guest", guest.fetcher, 1), { loggedIn: false, children: [] });
  invalidateProfileChildren();
  let calls = 0;
  const failing = async () => { calls += 1; throw new Error("offline"); };
  await loadProfileChildren("u1", failing, 1);
  await loadProfileChildren("u1", failing, 2);
  assert.equal(calls, 2);
});

function accountFetcher() {
  // Mimics the server: the answer depends on the session cookie at request time.
  let session: string | null = "u1";
  const calls: Array<string | null> = [];
  const pending: Array<() => void> = [];
  const fetcher = () => {
    const owner = session;
    calls.push(owner);
    return new Promise<Response>((resolve) => {
      pending.push(() => resolve(owner
        ? new Response(JSON.stringify({ children: [{ id: "child-of-" + owner, name: owner }] }), { status: 200 })
        : new Response("{}", { status: 401 })));
    });
  };
  return { calls, pending, fetcher, signIn: (id: string | null) => { session = id; } };
}

test("an unresolved or unfinished sign-in never reads or fills the cache", async () => {
  invalidateProfileChildren();
  const { calls, fetcher } = countingFetcher();
  assert.deepEqual(await loadProfileChildren("", fetcher, 1), { loggedIn: false, children: [] });
  assert.deepEqual(await loadProfileChildren("   ", fetcher, 1), { loggedIn: false, children: [] });
  assert.equal(calls.length, 0);
});

test("switching accounts mid-request never serves the previous account's children", async () => {
  invalidateProfileChildren();
  const server = accountFetcher();
  const first = loadProfileChildren("u1", server.fetcher, 1);
  // u1 signs out and u2 signs in before u1's answer arrives.
  server.signIn("u2");
  const second = loadProfileChildren("u2", server.fetcher, 2);
  server.pending.forEach((resolve) => resolve());
  const [a, b] = await Promise.all([first, second]);
  assert.deepEqual(server.calls, ["u1", "u2"]);
  assert.deepEqual(a.children.map((c) => c.id), ["child-of-u1"]);
  assert.deepEqual(b.children.map((c) => c.id), ["child-of-u2"]);
  // The slot now belongs to u2; u1's stale promise is gone.
  const again = await loadProfileChildren("u2", server.fetcher, 3);
  assert.equal(server.calls.length, 2);
  assert.deepEqual(again.children.map((c) => c.id), ["child-of-u2"]);
  // Back to u1 within the reuse window: asks again, never reuses u2's answer.
  server.signIn("u1");
  const back = loadProfileChildren("u1", server.fetcher, 4);
  server.pending.at(-1)!();
  assert.deepEqual((await back).children.map((c) => c.id), ["child-of-u1"]);
  assert.equal(server.calls.length, 3);
});

test("sign-out invalidates: the same account signing in again reads fresh data", async () => {
  invalidateProfileChildren();
  const { calls, fetcher } = countingFetcher();
  await loadProfileChildren("u1", fetcher, 1);
  invalidateProfileChildren(); // what the builder does when the account goes away
  await loadProfileChildren("u1", fetcher, 2);
  assert.equal(calls.length, 2);
});

test("callers pass the resolved account id, never a fallback key", async () => {
  const { readFileSync } = await import("node:fs");
  for (const file of [
    "src/features/birthday/builder/components/PartyForChildSection.tsx",
    "src/features/birthday/builder/hooks/useBirthdayBuilderWithGate.ts",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /loadProfileChildren\([^)]*\?\?/, file);
    assert.doesNotMatch(source, /pending-login/, file);
  }
});
