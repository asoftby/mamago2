import { AUTH_STATE_CHANGED_EVENT } from "@/lib/auth/client";
import type { ProfileChildPayload } from "./profileChildSelection";

export type ProfileChildrenResult = { loggedIn: boolean; children: ProfileChildPayload[] };

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * The builder asks for the parent's children from several places at once (the
 * child section and the post-login prompt). One account gets one request: calls
 * with the same account id share the request in flight and its result.
 *
 * Privacy rules (children are personal data):
 * - the key is always the id of the account AuthProvider has resolved; there is
 *   no fallback key, so an unresolved or finished sign-in never reads the cache;
 * - one slot only: another account replaces it and can never be served the
 *   previous account's children;
 * - sign-in, sign-out (AUTH_STATE_CHANGED_EVENT), a return to this tab (the
 *   session may have changed in another tab) and every write to /api/children
 *   drop the cached read.
 * The server answers by session cookie, not by this key; checking the owner in
 * the response needs a server field (requested from the server owner).
 */
let cached: { key: string; at: number; result: Promise<ProfileChildrenResult> } | null = null;

/** Long enough to merge the reads of one screen, short enough to see children added on another page. */
export const PROFILE_CHILDREN_REUSE_MS = 15_000;

let listening = false;
function listenForAccountChanges(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener(AUTH_STATE_CHANGED_EVENT, invalidateProfileChildren);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") invalidateProfileChildren();
  });
}

export function loadProfileChildren(
  accountId: string, fetcher: Fetcher = fetch, now: number = Date.now(),
): Promise<ProfileChildrenResult> {
  const key = accountId.trim();
  if (!key) return Promise.resolve({ loggedIn: false, children: [] });
  listenForAccountChanges();
  if (cached?.key === key && now - cached.at < PROFILE_CHILDREN_REUSE_MS) return cached.result;
  const result = fetcher("/api/children", { credentials: "same-origin" })
    .then(async (res): Promise<ProfileChildrenResult> => {
      if (!res.ok) return { loggedIn: false, children: [] };
      const data = (await res.json().catch(() => ({}))) as { children?: ProfileChildPayload[] };
      return { loggedIn: true, children: Array.isArray(data.children) ? data.children : [] };
    })
    .catch((): ProfileChildrenResult => {
      // A network failure must not be remembered as "no children".
      if (cached?.key === key) cached = null;
      return { loggedIn: false, children: [] };
    });
  cached = { key, at: now, result };
  return result;
}

export function invalidateProfileChildren(): void {
  cached = null;
}
