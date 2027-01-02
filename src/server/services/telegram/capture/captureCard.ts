import { encodeCallback, type DecodedCallback } from "./callbackCodec";
import { SCHEDULE_INCOMPLETE_RULE } from "./captureRules";
import { pendingClarification, CLARIFICATION_QUESTIONS, SCHEDULE_CLARIFICATION_UNRESOLVED } from "./schedulePilot";
import type { CaptureDraft, CaptureEntry } from "./captureDraft.schema";
import { canRenderSchedule, renderScheduleHtml } from "./captureScheduleCard";
import { usesExactScheduleDedupe } from "./scheduleExactDuplicates";
import { CAPTURE_TARGET_ALL_RULE, CAPTURE_TARGET_CHILD_RULE, CAPTURE_TARGET_ME_RULE } from "./captureReplies";
import { SELF_LABEL } from "@/lib/family/selfLabel";

export type CaptureCard = {
  text: string;
  parseMode?: "HTML";
  replyMarkup?: {
    inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
  };
};

function dateTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  const datePart = new Intl.DateTimeFormat("ru-BY", {
    timeZone: "Europe/Minsk",
    day: "numeric",
    month: "long",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("ru-BY", {
    timeZone: "Europe/Minsk",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return `${datePart}, ${timePart}`;
}

function entryLines(
  entry: CaptureEntry,
  childNames: ReadonlyMap<string, string>,
): string[] {
  const lines: string[] = [];
  lines.push(
    entry.title.value.trim() ||
      (entry.entryType === "TASK" ? "Задача" : "Событие"),
  );

  const when = dateTime(entry.startsAt.value ?? entry.dueAt.value);
  const childName = entry.child.childId
    ? childNames.get(entry.child.childId)
    : null;
  const meta: string[] = [];
  if (when) {
    const inferred =
      entry.startsAt.state === "inferred" || entry.dueAt.state === "inferred";
    meta.push(`${inferred ? "⚠️ " : ""}${when}`);
  }
  if (childName) {
    meta.push(`${entry.child.state === "inferred" ? "⚠️ " : ""}${childName}`);
  }
  if (meta.length) lines.push(meta.join(" · "));

  if (entry.location.value) {
    lines.push(
      `${entry.location.state === "inferred" ? "⚠️ " : ""}${entry.location.value}`,
    );
  }

  if (entry.requirements.length) {
    lines.push("", "Подготовить:");
    for (const requirement of entry.requirements) {
      const due = dateTime(requirement.dueAt);
      lines.push(`• ${requirement.text}${due ? ` — до ${due}` : ""}`);
    }
  }
  return lines;
}

export function renderChildChoiceCard(
  inboxItemId: string,
  children: Array<{ id: string; name: string | null }>,
): CaptureCard {
  return {
    text: "Для кого это?",
    replyMarkup: {
      inline_keyboard: [
        ...children.map((child) => [
          {
            text: child.name?.trim() || "Ребёнок",
            callback_data: encodeCallback({
              kind: "inbox_child" as const,
              inboxItemId,
              childId: child.id,
            }),
          },
        ]),
        [
          { text: "Изменить", callback_data: encodeCallback({ kind: "inbox", action: "edit", inboxItemId }) },
          { text: "Исправить текст", callback_data: encodeCallback({ kind: "inbox", action: "replace", inboxItemId }) },
        ],
        [{ text: "Не то", callback_data: encodeCallback({ kind: "inbox", action: "no", inboxItemId }) }],
      ],
    },
  };
}

export function renderCaptureCard(
  inboxItemId: string,
  draft: CaptureDraft,
  ruleCodes: readonly string[],
  childNames: ReadonlyMap<string, string>,
  revision?: number,
  exactDuplicates?: ReadonlySet<number>,
): CaptureCard {
  const encode = (decoded: Exclude<DecodedCallback, { kind: "requirement_done" }>) =>
    encodeCallback({ ...decoded, revision });
  if (ruleCodes.includes("CAPTURE_SCHEDULE_EDIT_BUSY")) {
    return { text: "Обрабатываю изменения. Дождитесь обновлённой карточки." };
  }
  const question = pendingClarification(ruleCodes);
  if (question || ruleCodes.includes(SCHEDULE_CLARIFICATION_UNRESOLVED)) {
    return {
      text: question
        ? CLARIFICATION_QUESTIONS[question] + "\n\nОтветьте одним сообщением."
        : "Не удалось однозначно определить расписание. Ничего не добавлено. Пришлите исходное расписание и точное поручение заново.",
      replyMarkup: { inline_keyboard: [[{ text: "Отменить", callback_data: encode({ kind: "inbox", action: "no", inboxItemId }) }]] },
    };
  }
  if (draft.intent === "NONE" || draft.entries.length === 0) {
    return {
      text: "Не нашёл здесь событие или задачу. Можно отправить исправленное описание целиком.",
      replyMarkup: {
        inline_keyboard: [
          [{ text: "Исправить текст", callback_data: encode({ kind: "inbox", action: "replace", inboxItemId }) }],
          [{ text: "Не то", callback_data: encode({ kind: "inbox", action: "no", inboxItemId }) }],
        ],
      },
    };
  }

  if (draft.intent !== "CREATE") {
    return {
      text: "Похоже, это изменение уже добавленного события. Подтверждение изменений пока недоступно; можно исправить текст и распознать заново.",
      replyMarkup: {
        inline_keyboard: [
          [{ text: "Исправить текст", callback_data: encode({ kind: "inbox", action: "replace", inboxItemId }) }],
          [{ text: "Не то", callback_data: encode({ kind: "inbox", action: "no", inboxItemId }) }],
        ],
      },
    };
  }

  const duplicate = ruleCodes.includes("DUPLICATE_FOUND");
  const header = duplicate ? "Похоже, это уже в плане" : "Вот что получилось:";

  const target = ruleCodes.includes(CAPTURE_TARGET_ME_RULE)
    ? SELF_LABEL
    : ruleCodes.includes(CAPTURE_TARGET_ALL_RULE)
      ? "Для всех"
      : ruleCodes.includes(CAPTURE_TARGET_CHILD_RULE)
        ? childNames.get(draft.entries[0]?.child.childId ?? "") ?? "Ребёнок"
        : null;
  const choices = [
    { text: `${target === SELF_LABEL ? "✓ " : ""}${SELF_LABEL}`, callback_data: encode({ kind: "inbox_target", target: "me", inboxItemId }) },
    ...[...childNames.entries()].map(([childId, name]) => ({
      text: `${target === name ? "✓ " : ""}${name}`,
      callback_data: encode({ kind: "inbox_child", inboxItemId, childId }),
    })),
    { text: `${target === "Для всех" ? "✓ " : ""}Для всех`, callback_data: encode({ kind: "inbox_target", target: "all", inboxItemId }) },
  ];
  const targetRows = [];
  for (let i = 0; i < choices.length; i += 3) targetRows.push(choices.slice(i, i + 3));

  const schedule = revision !== undefined && canRenderSchedule(draft.entries);
  const exactDedupe = revision !== undefined && usesExactScheduleDedupe(draft, ruleCodes);
  const skipped = exactDedupe ? exactDuplicates?.size ?? 0 : 0;
  const newCount = draft.entries.length - skipped;
  const scheduleHtml = schedule ? renderScheduleHtml(draft.entries, target, childNames, {
    incomplete: ruleCodes.includes(SCHEDULE_INCOMPLETE_RULE),
    duplicate,
    exactDuplicates: exactDedupe ? exactDuplicates : undefined,
  }) : null;
  if (schedule && scheduleHtml === null) {
    return {
      text: "Расписание слишком объёмное для одной карточки. Ничего не добавлено. Пришлите расписание меньшими частями.",
      replyMarkup: { inline_keyboard: [[{ text: "Отменить", callback_data: encode({ kind: "inbox", action: "no", inboxItemId }) }]] },
    };
  }
  const body = draft.entries.flatMap((entry, index) => [
    ...(index ? ["", "—"] : []),
    ...entryLines(entry, childNames),
  ]);

  return {
    text: scheduleHtml ?? [header, "", ...body, "", ...(ruleCodes.includes(SCHEDULE_INCOMPLETE_RULE) ? ["Не добавлю записи, для которых пока нет необходимых даты или времени.", ""] : []), ...(skipped ? [`Точных повторов: ${skipped}. Не добавлю их снова.`, ""] : []), `Для кого: ${target ?? "выберите перед добавлением"}`].join("\n"),
    ...(scheduleHtml === null ? {} : { parseMode: "HTML" as const }),
    replyMarkup: duplicate
      ? {
          inline_keyboard: [
            ...targetRows,
            [
              {
                text: "Уже добавлено",
                callback_data: encode({
                  kind: "inbox",
                  action: "no",
                  inboxItemId,
                }),
              },
              {
                text: exactDedupe ? (newCount === 0 ? "Готово" : "Добавить без точных повторов") : "Добавить ещё раз",
                callback_data: encode({
                  kind: "inbox",
                  action: "dup",
                  inboxItemId,
                }),
              },
            ],
            [
              { text: "Изменить", callback_data: encode({ kind: "inbox", action: "edit", inboxItemId }) },
              { text: "Исправить текст", callback_data: encode({ kind: "inbox", action: "replace", inboxItemId }) },
            ],
          ],
        }
      : {
          inline_keyboard: [
            ...targetRows,
            [
              {
                text: exactDedupe && skipped ? (newCount === 0 ? "Готово" : "Добавить новые") : "Добавить в план",
                callback_data: encode({
                  kind: "inbox",
                  action: "add",
                  inboxItemId,
                }),
              },
            ],
            [
              {
                text: "Изменить",
                callback_data: encode({
                  kind: "inbox",
                  action: "edit",
                  inboxItemId,
                }),
              },
              {
                text: "Исправить текст",
                callback_data: encode({
                  kind: "inbox",
                  action: "replace",
                  inboxItemId,
                }),
              },
            ],
            [
              {
                text: schedule ? "Отменить" : "Не то",
                callback_data: encode({
                  kind: "inbox",
                  action: "no",
                  inboxItemId,
                }),
              },
            ],
          ],
        },
  };
}
