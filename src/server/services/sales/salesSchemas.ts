import { z } from "zod";
import {
  CHANNELS, CLIENT_LIST_FILTERS, CONTACT_TYPES, DIRECTIONS, LOST_REASONS, OUTCOMES, SALES_STAGES,
  parseClientKey, parseContactValue,
} from "@/features/sales/model";
import { LETTER_MAX } from "@/features/sales/offer";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";

/** Strict input of the sales screens: private contact data, administrators only. */
const line = (max: number) => z.string().trim().max(max);
const required = (max: number, message: string) => line(max).min(1, message);
const optional = (max: number) => line(max).transform((value) => value || null).nullable().optional();

/** «YYYY-MM-DDTHH:mm», Minsk wall clock. An impossible date such as 31 February is refused. */
const minskMoment = z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, "Выберите дату").transform((value, ctx) => {
  const [date, time] = value.split("T") as [string, string];
  const moment = localWallClockToUtc(date, time);
  if (Number.isNaN(moment.getTime()) || getLocalDateKey(moment) !== date) {
    ctx.addIssue({ code: "custom", message: "Такой даты нет" });
    return z.NEVER;
  }
  return moment;
});

const contactValue = required(200, "Укажите телефон, почту или аккаунт").transform((value, ctx) => {
  const parsed = parseContactValue(value);
  if (!parsed || (parsed.email && !z.email().safeParse(parsed.email).success)) {
    ctx.addIssue({ code: "custom", message: "Проверьте телефон или почту" });
    return z.NEVER;
  }
  return parsed;
});

const unp = z.string().trim().regex(/^(\d{9})?$/, "УНП состоит из 9 цифр").transform((value) => value || null).nullable().optional();

export const clientKeySchema = z.string().max(50).transform((value, ctx) => {
  const ref = parseClientKey(value);
  if (!ref) {
    ctx.addIssue({ code: "custom", message: "Клиент не найден" });
    return z.NEVER;
  }
  return ref;
});

export const nextStepSchema = z.strictObject({ text: required(240, "Напишите, что сделать дальше"), at: minskMoment });

export const createClientSchema = z.strictObject({
  name: line(200).min(2, "Укажите название"),
  contactName: optional(200),
  contact: contactValue,
  unp,
  source: optional(64),
  requestKey: z.uuid(),
});

export const duplicateSchema = z.strictObject({ name: line(200), contact: line(200), unp: line(20) });

export const logContactSchema = z.strictObject({
  type: z.enum(CONTACT_TYPES),
  text: line(4000),
  channel: z.enum(CHANNELS).nullable().optional(),
  direction: z.enum(DIRECTIONS).nullable().optional(),
  contactName: optional(200),
  outcome: z.enum(OUTCOMES).nullable().optional(),
  occurredAt: minskMoment,
  lostReason: z.enum(LOST_REASONS).nullable().optional(),
  next: nextStepSchema.nullable().optional(),
  requestKey: z.uuid(),
}).superRefine((value, ctx) => {
  const fail = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (!value.text && value.outcome !== "NO_ANSWER") fail("text", "Напишите пару слов о разговоре");
  if (value.occurredAt.getTime() > Date.now() + 5 * 60_000) fail("occurredAt", "Разговор не может быть в будущем");
  if (value.type === "NOTE") {
    if (value.outcome || value.channel || value.direction || value.lostReason) fail("type", "У заметки нет итога и канала");
    return;
  }
  if (!value.direction) fail("direction", "Укажите, кто начал разговор");
  if (value.type === "MESSAGE" && !value.channel) fail("channel", "Укажите, где писали");
  if (value.type !== "MESSAGE" && value.channel) fail("channel", "Канал бывает только у сообщения");
  if (!value.outcome) fail("outcome", "Выберите итог");
  if (value.outcome === "REFUSED" ? !value.lostReason : value.lostReason) fail("lostReason", "Выберите причину отказа");
  if (value.outcome && value.outcome !== "REFUSED" && !value.next) {
    fail("next", "Назначьте следующий шаг и дату, чтобы клиент не потерялся");
  }
});

export const sendOfferSchema = z.strictObject({
  text: required(LETTER_MAX, "Напишите текст письма"), channel: z.enum(CHANNELS, "Выберите, куда отправили"), requestKey: z.uuid(),
});

export const changeClientSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("stage"), stage: z.enum(SALES_STAGES), lostReason: z.enum(LOST_REASONS).nullable().optional() })
    .refine((value) => value.stage !== "LOST" || Boolean(value.lostReason), { path: ["lostReason"], message: "Выберите причину отказа" }),
  z.strictObject({ action: z.literal("next"), next: nextStepSchema.nullable() }),
  z.strictObject({
    action: z.literal("amount"),
    amount: z.string().trim().transform((value) => value.replace(",", ".")).pipe(z.string().regex(/^(\d{1,10}(\.\d{1,2})?)?$/, "Сумма в рублях, например 180")),
  }),
  z.strictObject({ action: z.literal("doNotContact"), value: z.boolean() }),
]);

export const addContactSchema = z.strictObject({ name: required(200, "Укажите имя"), role: optional(100), contact: contactValue });

export const clientListSchema = z.strictObject({
  search: line(100).default(""),
  filter: z.enum(CLIENT_LIST_FILTERS).default("need"),
  page: z.number().int().min(1).max(1000).default(1),
});

export const catalogSearchSchema = z.strictObject({ search: line(100) });
export const catalogAddSchema = z.strictObject({ placeId: z.string().min(8).max(40) });

/** What an editor decides about one mention in an article. */
export const mentionDecisionSchema = z.discriminatedUnion("action", [
  /** «Это место из каталога»: the place found by the system or picked by hand. */
  z.strictObject({ action: z.literal("place"), placeId: z.string().min(8).max(40) }),
  z.strictObject({ action: z.literal("create") }),
  z.strictObject({ action: z.literal("list"), name: line(200).min(2, "Укажите название"), contact: z.union([z.literal("").transform(() => null), contactValue]), unp }),
  z.strictObject({ action: z.literal("client") }),
  z.strictObject({ action: z.literal("skip") }),
  z.strictObject({ action: z.literal("reset") }),
]);
export const mentionAddSchema = z.strictObject({
  name: line(200).min(2, "Укажите название"), contact: z.union([z.literal("").transform(() => null), contactValue]), unp, requestKey: z.uuid(),
});

export const claimApproveSchema = z.object({ note: optional(1000), eventIds: z.array(z.string().min(8).max(40)).max(200).default([]) });
