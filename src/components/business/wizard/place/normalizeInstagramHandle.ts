import { normalizeInstagramUsername } from "@/lib/instagram/extractUsername";

/**
 * Normalizes free-form Instagram input (`@username`, a bare username, or a
 * full profile URL) into the bare handle stored on `Place.instagramHandle`,
 * plus the canonical `instagramUrl` derived from it. Used by both the
 * Contacts step's input and anywhere else that needs the same normalization.
 *
 * The rules are the server's (`normalizeInstagramUsername`). Text that is not a
 * profile yet stays as typed, without a URL: a post link must not become the
 * handle "p", and a half-typed address must remain editable.
 */
export function normalizeInstagramHandle(value: string): {
  instagramHandle: string;
  instagramUrl: string | null;
} {
  const username = normalizeInstagramUsername(value);
  return {
    instagramHandle: username ?? value.trim(),
    instagramUrl: username ? `https://instagram.com/${username}` : null,
  };
}

/**
 * Whether the Photos step should offer one-click Instagram avatar import —
 * only once a real profile handle is set (Contacts step) and the wizard has a session to
 * upload into. A missing handle must never block or affect the normal
 * manual logo upload — it only means this optional shortcut isn't shown.
 */
export function shouldShowInstagramAvatarImport(params: {
  instagramHandle: string | null | undefined;
  wizardSessionId: string | null | undefined;
}): boolean {
  return !!normalizeInstagramUsername(params.instagramHandle ?? "") && !!params.wizardSessionId;
}
