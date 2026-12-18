import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { NotificationApiRow } from "@/lib/notifications/types";
import { NotificationListItem } from "./NotificationListItem";

const row: NotificationApiRow = {
  id: "n1", userId: "u", audience: "USER", type: "REMINDER", entityType: "PLAN_ITEM", entityId: "p1",
  title: "Удалось купить билеты?", body: "Секретный сеанс · 09.12.2026 · 18:00",
  actionMode: "NONE", actionUrl: null, ctaLabel: null, ctaAction: null, modalTitle: null, modalBody: null,
  createdAt: "2026-12-09T12:15:00Z", updatedAt: "2026-12-09T12:15:00Z", readAt: null, archivedAt: null,
  seenAt: null, expiresAt: null, isPinned: false, metadata: { externalParticipation: "ticket", date: "2026-12-09" },
};
const render = (notification: NotificationApiRow, compact = true) => renderToStaticMarkup(
  <NotificationListItem notification={notification} compact={compact} onClick={() => undefined} />,
);
for (const compact of [true, false]) {
  const html = render(row, compact);
  assert.match(html, /Да, купили/);
  assert.match(html, /Пока нет/);
  assert.doesNotMatch(html, /href="\/n\//);
  const closed = render({ ...row, metadata: { ...row.metadata, answer: "closed" } }, compact);
  assert.match(closed, /Вопрос больше не актуален/);
  assert.doesNotMatch(closed, /Да, купили/);
  const yes = render({ ...row, metadata: { ...row.metadata, answer: "yes" } }, compact);
  assert.match(yes, /Билеты куплены/);
  assert.doesNotMatch(yes, /Пока нет/);
  assert.match(render({ ...row, metadata: { externalParticipation: "registration" } }, compact), /Да, записались/);
  assert.doesNotMatch(render({ ...row, archivedAt: row.createdAt }, compact), /Да, купили/);
  assert.match(render({ ...row, metadata: null, actionMode: "PAGE" }, compact), /href="\/n\/n1"/);
}
console.log("ExternalParticipationNotification tests: OK");
