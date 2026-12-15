import assert from "node:assert/strict";
import test from "node:test";
import { draft, entry } from "./captureDraft.testkit";
import { CAPTURE_TARGET_CHILD_RULE } from "./captureReplies";
import { SCHEDULE_INCOMPLETE_RULE } from "./captureRules";
import {
  renderCaptureCard,
  renderChildChoiceCard,
} from "./captureCard";

test("CREATE card renders add/edit/no callbacks and inferred markers", () => {
  const value = draft({
    entries: [
      entry({
        child: { childId: "child-1", raw: null, state: "inferred" },
        startsAt: {
          value: "2026-10-09T09:30:00+03:00",
          state: "inferred",
          basis: "9 октября",
        },
        location: {
          value: "Музей",
          placeId: null,
          state: "stated",
        },
        requirements: [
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

  const card = renderCaptureCard(
    "inbox-1",
    value,
    [],
    new Map([["child-1", "Тая"]]),
  );

  assert.match(card.text, /^Вот что получилось:/);
  assert.match(card.text, /⚠️/);
  assert.match(card.text, /Тая/);
  assert.match(card.text, /взять воду/);
  assert.deepEqual(
    card.replyMarkup?.inline_keyboard.flat().map((button) => button.callback_data),
    ["inb:target:inbox-1:me", "inb:child:inbox-1:child-1", "inb:target:inbox-1:all", "inb:add:inbox-1", "inb:edit:inbox-1", "inb:replace:inbox-1", "inb:no:inbox-1"],
  );
});

test("duplicate card never silently creates a second item", () => {
  const card = renderCaptureCard(
    "inbox-2",
    draft(),
    ["DUPLICATE_FOUND"],
    new Map(),
  );

  assert.match(card.text, /уже в плане/);
  assert.deepEqual(
    card.replyMarkup?.inline_keyboard.flat().map((button) => button.callback_data),
    ["inb:target:inbox-2:me", "inb:target:inbox-2:all", "inb:no:inbox-2", "inb:dup:inbox-2", "inb:edit:inbox-2", "inb:replace:inbox-2"],
  );
});

test("child choice uses inbox_child callbacks", () => {
  const card = renderChildChoiceCard("inbox-3", [
    { id: "c1", name: "Тая" },
    { id: "c2", name: "Стёпа" },
  ]);

  assert.equal(card.text, "Для кого это?");
  assert.deepEqual(
    card.replyMarkup?.inline_keyboard.flat().map((button) => button.callback_data),
    ["inb:child:inbox-3:c1", "inb:child:inbox-3:c2", "inb:edit:inbox-3", "inb:replace:inbox-3", "inb:no:inbox-3"],
  );
});

test("a screenshot interpreted as NONE still offers a way to replace the text", () => {
  const card = renderCaptureCard(
    "inbox-none",
    draft({ intent: "NONE", entries: [] }),
    [],
    new Map(),
  );
  assert.match(card.text, /исправленное описание/);
  assert.deepEqual(
    card.replyMarkup?.inline_keyboard.flat().map((button) => button.callback_data),
    ["inb:replace:inbox-none", "inb:no:inbox-none"],
  );
});

test("a screenshot interpreted as UPDATE still allows full text replacement", () => {
  const card = renderCaptureCard(
    "inbox-update",
    draft({ intent: "UPDATE" }),
    [],
    new Map(),
  );
  assert.deepEqual(
    card.replyMarkup?.inline_keyboard.flat().map((button) => button.callback_data),
    ["inb:replace:inbox-update", "inb:no:inbox-update"],
  );
});


test("single task, event and multiple entries use the same calm preview heading", () => {
  for (const entries of [
    [entry({ entryType: "EVENT" })],
    [entry({ entryType: "TASK" })],
    [entry({ entryType: "TASK" }), entry({ entryType: "EVENT" })],
  ]) {
    const card = renderCaptureCard("heading-test", draft({ entries }), [], new Map());
    assert.match(card.text, /^Вот что получилось:/);
    assert.doesNotMatch(card.text, /Нашёл (событие|задачу)/);
  }
});


test("pilot preview explains incomplete entries and shows selected child before confirmation", () => {
  const value = draft({ entries: [entry({ child: { childId: "c1", raw: "Маше", state: "stated" } })] });
  const card = renderCaptureCard("pilot-1", value, [CAPTURE_TARGET_CHILD_RULE, SCHEDULE_INCOMPLETE_RULE], new Map([["c1", "Маша"]]));
  assert.match(card.text, /Не добавлю записи/);
  assert.match(card.text, /Для кого: Маша/);
  assert.ok(card.replyMarkup?.inline_keyboard.flat().some((button) => button.text === "✓ Маша"));
  assert.ok(card.replyMarkup?.inline_keyboard.flat().some((button) => button.text === "Добавить в план"));
});

test("pilot card binds every action to the shown revision", () => {
  const card = renderCaptureCard("versioned", draft(), [], new Map([["child-1", "Маша"]]), 3);
  assert.ok(card.replyMarkup?.inline_keyboard.flat().every((button) => button.callback_data.startsWith("iv:") && button.callback_data.endsWith(":3")));
});


test("clarification and unresolved pilot cards expose only cancellation, not write or edit actions", () => {
  for (const [code, expected] of [
    ["CAPTURE_SCHEDULE_ASK_GROUP", /В какой группе/],
    ["CAPTURE_SCHEDULE_ASK_WEEK", /На какую неделю/],
    ["CAPTURE_SCHEDULE_ASK_RECIPIENT", /Для кого/],
    ["CAPTURE_SCHEDULE_CLARIFICATION_UNRESOLVED", /Ничего не добавлено/],
  ] as const) {
    const card = renderCaptureCard("question", draft(), [code], new Map(), 2);
    assert.match(card.text, expected);
    assert.deepEqual(card.replyMarkup?.inline_keyboard.flat().map(b => b.callback_data), ["iv:no:question:2"]);
  }
});
