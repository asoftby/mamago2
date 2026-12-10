import type { ProfileChildPayload } from "./profileChildSelection";

export type ProfileChildrenResult = { loggedIn: boolean; children: ProfileChildPayload[] };

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * The builder asks for the parent's children from several places at once (the
 * child section and the post-login prompt). One account gets one request: calls
 * with the same key share the request in flight and its result. A write to
 * /api/children must call invalidateProfileChildren() so the next read is fresh.
 */
let cached: { key: string; at: number; result: Promise<ProfileChildrenResult> } | null = null;

/** Long enough to merge the reads of one screen, short enough to see children added on another page. */
export const PROFILE_CHILDREN_REUSE_MS = 15_000;

export function loadProfileChildren(
  key: string, fetcher: Fetcher = fetch, now: number = Date.now(),
): Promise<ProfileChildrenResult> {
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
