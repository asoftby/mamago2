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
