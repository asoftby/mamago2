/**
 * callback_data codec for inbox/requirement buttons (spec v1.3, section 9).
 * Telegram limits callback_data to 64 bytes; building fails above that.
 */
export const CALLBACK_DATA_MAX_BYTES = 64;

export type InboxCallbackAction = "add" | "edit" | "replace" | "no" | "dup" | "upd" | "new" | "sm" | "sx";

export type DecodedCallback =
  | { kind: "inbox"; action: InboxCallbackAction; inboxItemId: string; revision?: number }
  | { kind: "inbox_child"; inboxItemId: string; childId: string; revision?: number }
  | { kind: "inbox_target"; inboxItemId: string; target: "me" | "all"; revision?: number }
  | { kind: "requirement_done"; requirementId: string };

const INBOX_ACTIONS: readonly InboxCallbackAction[] = ["add", "edit", "replace", "no", "dup", "upd", "new", "sm", "sx"];

function assertId(value: string, label: string): void {
  if (!value || value.includes(":")) {
    throw new Error(`Invalid ${label} for callback_data`);
  }
}

export function encodeCallback(decoded: DecodedCallback): string {
  let data: string;
  switch (decoded.kind) {
    case "inbox":
      assertId(decoded.inboxItemId, "inboxItemId");
      data = `inb:${decoded.action}:${decoded.inboxItemId}`;
      break;
    case "inbox_child":
      assertId(decoded.inboxItemId, "inboxItemId");
      assertId(decoded.childId, "childId");
      data = `inb:child:${decoded.inboxItemId}:${decoded.childId}`;
      break;
    case "inbox_target":
      assertId(decoded.inboxItemId, "inboxItemId");
      data = `inb:target:${decoded.inboxItemId}:${decoded.target}`;
      break;
    case "requirement_done":
      assertId(decoded.requirementId, "requirementId");
      data = `req:done:${decoded.requirementId}`;
      break;
  }
  if (decoded.kind !== "requirement_done" && decoded.revision !== undefined) {
    if (!Number.isSafeInteger(decoded.revision) || decoded.revision < 1) throw new Error("Invalid callback revision");
    data = data.replace(/^inb:/u, "iv:") + ":" + decoded.revision.toString(36);
  }
  if (new TextEncoder().encode(data).length > CALLBACK_DATA_MAX_BYTES) {
    throw new Error(`callback_data exceeds ${CALLBACK_DATA_MAX_BYTES} bytes`);
  }
  return data;
}

export function decodeCallback(data: string | null | undefined): DecodedCallback | null {
  if (!data || new TextEncoder().encode(data).length > CALLBACK_DATA_MAX_BYTES) return null;
  const parts = data.split(":");

  let revision: number | undefined;
  if (parts[0] === "iv") {
    const raw = parts.pop() ?? "";
    revision = Number.parseInt(raw, 36);
    if (!Number.isSafeInteger(revision) || revision < 1 || revision.toString(36) !== raw) return null;
    parts[0] = "inb";
  }
  const version = revision === undefined ? {} : { revision };
  if (parts[0] === "inb") {
    if (parts[1] === "target") {
      if (parts.length !== 4 || !parts[2] || (parts[3] !== "me" && parts[3] !== "all")) return null;
      return { kind: "inbox_target", inboxItemId: parts[2], target: parts[3], ...version };
    }
    if (parts[1] === "child") {
      if (parts.length !== 4 || !parts[2] || !parts[3]) return null;
      return { kind: "inbox_child", inboxItemId: parts[2], childId: parts[3], ...version };
    }
    const action = INBOX_ACTIONS.find((candidate) => candidate === parts[1]);
    if (!action || parts.length !== 3 || !parts[2]) return null;
    return { kind: "inbox", action, inboxItemId: parts[2], ...version };
  }

  if (parts[0] === "req") {
    if (parts[1] !== "done" || parts.length !== 3 || !parts[2]) return null;
    return { kind: "requirement_done", requirementId: parts[2] };
  }

  return null;
}
