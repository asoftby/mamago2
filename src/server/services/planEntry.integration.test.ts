import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { Prisma, PrismaClient } from "@prisma/client";
import { draft, entry } from "./telegram/capture/captureDraft.testkit";
import {
  createFromDraft,
  discardInboxDraft,
  PlanEntryError,
} from "./planEntry.service";

const db = new PrismaClient();
const run = randomUUID().slice(0, 8);
const userId = `pr4-${run}-user`;
const childId = `pr4-${run}-child`;
const inboxIds: string[] = [];

async function seedInbox(over: {
  id: string;
  duplicate?: boolean;
  target?: "child" | "me" | "all" | null;
}) {
  const target = over.target === undefined ? "child" : over.target;
  const targetCode = target === "me" ? "CAPTURE_TARGET_ME"
    : target === "all" ? "CAPTURE_TARGET_ALL"
    : target === "child" ? "CAPTURE_TARGET_CHILD" : null;
  const value = draft({
    entries: [
      entry({
        child: target === "child"
          ? { childId, raw: "Тая", state: "stated" }
          : { childId: null, raw: null, state: "missing" },
        location: {
          value: "Музей",
          placeId: null,
          state: "stated",
        },
        requirements: [
          {
            kind: "PAY",
            text: "передать 15 BYN",
            dueAt: "2026-10-07T00:00:00+03:00",
            dueHasTime: false,
            amount: 15,
            currency: "BYN",
            state: "stated",
          },
          {
            kind: "BRING",
            text: "взять воду",
            dueAt: null,
            dueHasTime: false,
            amount: null,
            currency: null,
            state: "stated",
          },
        ],
      }),
    ],
  });

  inboxIds.push(over.id);
  await db.inboxItem.create({
    data: {
      id: over.id,
      userId,
      environment: "DEV",
      telegramChatId: BigInt(987654321),
      sourceKind: "TEXT",
      anchorAt: new Date("2026-10-06T12:00:00.000Z"),
      anchorIsForward: false,
      debounceUntil: new Date("2026-10-06T12:00:00.000Z"),
      status: "DRAFT_READY",
      intent: "CREATE",
      draft: value as unknown as Prisma.InputJsonValue,
      draftVersion: 1,
      ruleCodes: [...(over.duplicate ? ["DUPLICATE_FOUND"] : []), ...(targetCode ? [targetCode] : [])],
      purgeAfter: new Date("2026-10-13T12:00:00.000Z"),
      parts: {
        create: {
          environment: "DEV",
          telegramUpdateId: BigInt(
            800000000 + Math.floor(Math.random() * 100000000),
          ),
          telegramMessageId: 1,
          kind: "TEXT",
          text: "private marker",
          position: 0,
        },
      },
    },
  });
}

after(async () => {
  await db.planItem.deleteMany({ where: { inboxItemId: { in: inboxIds } } });
  await db.inboxItem.deleteMany({ where: { id: { in: inboxIds } } });
  await db.child.deleteMany({ where: { id: childId } });

  const memberships = await db.familyMembership.findMany({
    where: { userId },
    select: { familyId: true },
  });
  await db.user.deleteMany({ where: { id: userId } });
  if (memberships.length) {
    await db.family.deleteMany({
      where: { id: { in: memberships.map((row) => row.familyId) } },
    });
  }
  await db.$disconnect();
});

test("createFromDraft is idempotent and clears raw inbox data", async () => {
  await db.user.create({
    data: { id: userId, email: `${userId}@example.test` },
  });
  await db.child.create({
    data: { id: childId, parentId: userId, name: "Тая" },
  });

  const inboxId = `pr4-${run}-normal`;
  await seedInbox({ id: inboxId });

  const first = await createFromDraft({ userId }, inboxId);
  const second = await createFromDraft({ userId }, inboxId);

  assert.equal(first.status, "created");
  assert.equal(first.planItemIds.length, 1);
  assert.equal(second.status, "already_handled");

  const rows = await db.planItem.findMany({
    where: { inboxItemId: inboxId },
    include: { requirements: true },
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.source, "TELEGRAM_FORWARD");
  assert.equal(rows[0]!.entryType, "EVENT");
  assert.equal(rows[0]!.date, "2026-10-09");
  assert.equal(rows[0]!.childId, childId);
  assert.equal(rows[0]!.requirements.length, 2);

  const inbox = await db.inboxItem.findUniqueOrThrow({
    where: { id: inboxId },
    include: { parts: true },
  });
  assert.equal(inbox.status, "CONFIRMED");
  assert.equal(inbox.draft, null);
  assert.ok(inbox.parts.every((part) => part.text === null));
});

test("duplicate draft needs explicit add-anyway confirmation", async () => {
  const inboxId = `pr4-${run}-dup`;
  await seedInbox({ id: inboxId, duplicate: true });

  await assert.rejects(
    () => createFromDraft({ userId }, inboxId),
    (error: unknown) =>
      error instanceof PlanEntryError &&
      error.code === "DUPLICATE_REQUIRES_CONFIRMATION",
  );

  const untouched = await db.inboxItem.findUniqueOrThrow({
    where: { id: inboxId },
    select: { status: true },
  });
  assert.equal(untouched.status, "DRAFT_READY");

  const confirmed = await createFromDraft(
    { userId },
    inboxId,
    { allowDuplicate: true },
  );
  assert.equal(confirmed.status, "created");
  assert.equal(
    await db.planItem.count({ where: { inboxItemId: inboxId } }),
    1,
  );
});

test("Telegram capture saves adult and whole-family targets distinctly", async () => {
  const me = `pr4-${run}-me`;
  const all = `pr4-${run}-all`;
  await seedInbox({ id: me, target: "me" });
  await seedInbox({ id: all, target: "all" });
  await createFromDraft({ userId }, me);
  await createFromDraft({ userId }, all);
  const [mine, family] = await Promise.all([
    db.planItem.findFirstOrThrow({ where: { inboxItemId: me } }),
    db.planItem.findFirstOrThrow({ where: { inboxItemId: all } }),
  ]);
  assert.equal(mine.assigneeUserId, userId);
  assert.equal(mine.childId, null);
  assert.equal(family.assigneeUserId, null);
  assert.equal(family.childId, null);
  assert.equal(mine.visibility, "FAMILY");
  assert.equal(family.visibility, "FAMILY");
});

test("Telegram draft cannot be added before choosing a family member", async () => {
  const unselected = `pr4-${run}-unselected`;
  await seedInbox({ id: unselected, target: null });
  await assert.rejects(
    () => createFromDraft({ userId }, unselected),
    (error: unknown) => error instanceof PlanEntryError && error.code === "TARGET_NOT_SELECTED",
  );
  assert.equal((await db.inboxItem.findUniqueOrThrow({ where: { id: unselected } })).status, "DRAFT_READY");
});

test("pilot preview rejects old and unversioned confirmation or cancellation; current revision saves once", async () => {
  const id = `pr4-${run}-revision`;
  await seedInbox({ id });
  await db.inboxItem.update({ where: { id }, data: { draftVersion: 3, ruleCodes: ["CAPTURE_TARGET_CHILD", "CAPTURE_SCHEDULE_REVISION"] } });
  assert.equal((await createFromDraft({ userId }, id)).status, "already_handled");
  assert.equal((await createFromDraft({ userId }, id, { expectedRevision: 1 })).status, "already_handled");
  assert.equal(await discardInboxDraft({ userId }, id), "already_handled");
  assert.equal(await discardInboxDraft({ userId }, id, 1), "already_handled");
  assert.equal(await db.planItem.count({ where: { inboxItemId: id } }), 0);
  assert.equal((await createFromDraft({ userId }, id, { expectedRevision: 3 })).status, "created");
  assert.equal((await createFromDraft({ userId }, id, { expectedRevision: 3 })).status, "already_handled");
});


test("server blocks confirmation of a pilot question even with a valid-looking draft and current revision", async () => {
  const id = `pr4-${run}-question`;
  await seedInbox({ id });
  await db.inboxItem.update({ where: { id }, data: { ruleCodes: ["CAPTURE_TARGET_CHILD", "CAPTURE_SCHEDULE_REVISION", "CAPTURE_SCHEDULE_ASK_GROUP"] } });
  await assert.rejects(createFromDraft({ userId }, id, { expectedRevision: 1 }), (error: unknown) =>
    error instanceof PlanEntryError && error.code === "INVALID_DRAFT");
  assert.equal(await db.planItem.count({ where: { inboxItemId: id } }), 0);
});
