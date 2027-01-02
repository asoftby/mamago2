import { Prisma } from "@prisma/client";
import type { z } from "zod";
import {
  CATALOG_SOURCE, LOST_REASON_LABELS, SALES_STAGE_LABELS, clientKey, parseContactValue,
  type ClientRef, type SalesStage, type StoredRef,
} from "@/features/sales/model";
import { addDaysLocal, getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { REMIND_DAYS } from "@/features/sales/offer";
import { prismaBase } from "@/lib/prisma";
import { lockCrmLead, WorkDomainError } from "@/server/services/work/workService";
import type { addContactSchema, changeClientSchema, createClientSchema, logContactSchema, sendOfferSchema } from "./salesSchemas";

/**
 * Writes of the «Продажи» section. A client is a Business or a CrmLead that is not registered yet;
 * both have at most one SALES WorkItem, which carries the stage, the next step and the whole history.
 * Every write locks the client row first, so a double click or two tabs cannot create a second item.
 */
type Tx = Prisma.TransactionClient;
type Actor = { id: string };

const notFound = () => new WorkDomainError("NOT_FOUND", "Клиент не найден");

function audit(tx: Tx, actorId: string, action: string, entityType: string, entityId: string) {
  return tx.adminAuditLog.create({ data: { actorId, actorRole: "ADMIN", action, entityType, entityId } });
}

/** A lead that has registered meanwhile is served as its business; a catalogue place becomes a client here. */
async function lockClient(tx: Tx, actor: Actor, ref: ClientRef): Promise<{ ref: StoredRef; name: string }> {
  if (ref.kind === "place") return lockClient(tx, actor, await leadFromPlace(tx, actor, ref.id));
  if (ref.kind === "lead") {
    const [lead] = await tx.$queryRaw<{ name: string; businessId: string | null }[]>`
      SELECT "name", "businessId" FROM "CrmLead" WHERE "id" = ${ref.id} FOR UPDATE`;
    if (!lead) throw notFound();
    return lead.businessId ? lockClient(tx, actor, { kind: "business", id: lead.businessId }) : { ref, name: lead.name };
  }
  const [business] = await tx.$queryRaw<{ name: string }[]>`
    SELECT "name" FROM "Business" WHERE "id" = ${ref.id} FOR NO KEY UPDATE`;
  if (!business) throw notFound();
  return { ref, name: business.name };
}

const linkOf = (ref: StoredRef) => (ref.kind === "business" ? { businessId: ref.id } : { leadId: ref.id });

async function openDeal(tx: Tx, actor: Actor, requested: ClientRef) {
  const { ref, name } = await lockClient(tx, actor, requested);
  const deal = await tx.workItem.findFirst({
    where: { kind: "SALES", ...linkOf(ref) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  }) ?? await tx.workItem.create({
    data: {
      title: name, kind: "SALES", salesStage: "FIRST_CONTACT",
      assigneeId: actor.id, createdById: actor.id, ...linkOf(ref),
    },
  });
  return { ref, deal };
}

/** Stage, status and refusal reason always move together; the change goes to the history. */
async function moveStage(
  tx: Tx, actorId: string, deal: { id: string; salesStage: SalesStage | null; completedAt: Date | null },
  stage: SalesStage, lostReason: keyof typeof LOST_REASON_LABELS | null = null,
) {
  const closed = stage === "WON" || stage === "LOST";
  await tx.workItem.update({
    where: { id: deal.id },
    data: {
      salesStage: stage, lostReason: stage === "LOST" ? lostReason : null,
      status: stage === "WON" ? "DONE" : stage === "LOST" ? "CANCELED" : stage === "FIRST_CONTACT" ? "NEW" : "IN_PROGRESS",
      completedAt: closed ? deal.completedAt ?? new Date() : null,
    },
  });
  const from = deal.salesStage ?? "FIRST_CONTACT";
  if (from === stage) return;
  const reason = stage === "LOST" && lostReason ? `: ${LOST_REASON_LABELS[lostReason].toLowerCase()}` : "";
  await tx.workActivity.create({
    data: {
      workItemId: deal.id, actorId, type: "STATUS_CHANGE",
      body: `Этап: ${SALES_STAGE_LABELS[from]} → ${SALES_STAGE_LABELS[stage]}${reason}`,
    },
  });
}

export async function createClient(actor: Actor, input: z.infer<typeof createClientSchema>): Promise<{ key: string }> {
  return prismaBase.$transaction(async (tx) => {
    const replay = await tx.crmLead.findUnique({ where: { createRequestKey: input.requestKey }, select: { id: true } });
    if (replay) return { key: clientKey({ kind: "lead", id: replay.id }) };
    if (input.unp) {
      // Two tabs must not add the same company twice; the lock lives until commit.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"crm-unp:" + input.unp}))`;
      const taken = await tx.business.findFirst({ where: { unp: input.unp }, select: { id: true } })
        ?? await tx.crmLead.findFirst({ where: { unp: input.unp, businessId: null }, select: { id: true } });
      if (taken) throw new WorkDomainError("CONFLICT", "Клиент с таким УНП уже есть");
    }
    const lead = await tx.crmLead.create({
      data: {
        name: input.name, contactName: input.contactName ?? null, ...input.contact,
        unp: input.unp ?? null, source: input.source ?? null, createRequestKey: input.requestKey,
      },
    });
    const ref: StoredRef = { kind: "lead", id: lead.id };
    await openDeal(tx, actor, ref);
    await audit(tx, actor.id, "CREATE", "CrmLead", lead.id);
    return { key: clientKey(ref) };
  });
}

/** The client behind a catalogue place: its owner, or a lead created once. The lead has no deal yet, so the funnel stays clean. */
export async function leadFromPlace(tx: Tx, actor: Actor, placeId: string, source = CATALOG_SOURCE): Promise<StoredRef> {
  const [place] = await tx.$queryRaw<{
    title: string; phone: string | null; website: string | null; instagramHandle: string | null; instagramUrl: string | null; ownerBusinessId: string | null;
  }[]>`SELECT "title", "phone", "website", "instagramHandle", "instagramUrl", "ownerBusinessId" FROM "Place" WHERE "id" = ${placeId} FOR NO KEY UPDATE`;
  if (!place) throw new WorkDomainError("NOT_FOUND", "Место не найдено");
  if (place.ownerBusinessId) return { kind: "business", id: place.ownerBusinessId };
  const taken = await tx.crmLead.findUnique({ where: { placeId }, select: { id: true, businessId: true } });
  if (taken) return taken.businessId ? { kind: "business", id: taken.businessId } : { kind: "lead", id: taken.id };
  const site = place.website && /^https?:\/\//i.test(place.website) && place.website.length <= 2048 ? place.website : null;
  const lead = await tx.crmLead.create({
    data: {
      name: place.title.slice(0, 200), placeId, source, sourceUrl: site,
      phoneE164: place.phone ? parseContactValue(place.phone)?.phoneE164 ?? null : null,
      handle: (place.instagramHandle || place.instagramUrl)?.slice(0, 200) || null,
    },
  });
  await audit(tx, actor.id, "CREATE", "CrmLead", lead.id);
  return { kind: "lead", id: lead.id };
}

/** Takes an ownerless catalogue place to work. A second attempt opens the same client. */
export async function createClientFromPlace(actor: Actor, placeId: string): Promise<{ key: string }> {
  return prismaBase.$transaction(async (tx) => {
    const ref = await leadFromPlace(tx, actor, placeId);
    if (ref.kind === "lead") await openDeal(tx, actor, ref);
    return { key: clientKey(ref) };
  });
}

/** «Я отправил»: the letter goes to the history, the client to «Предложение», a reminder to the plan. */
const OFFER_REMINDER = "Напомнить о предложении";

export async function sendOffer(actor: Actor, requested: ClientRef, input: z.infer<typeof sendOfferSchema>, now = new Date()): Promise<{ key: string }> {
  return prismaBase.$transaction(async (tx) => {
    const { ref, deal } = await openDeal(tx, actor, requested);
    const key = clientKey(ref);
    const replay = await tx.workActivity.findUnique({ where: { requestKey: input.requestKey }, select: { workItemId: true } });
    if (replay) {
      if (replay.workItemId !== deal.id) throw new WorkDomainError("CONFLICT", "Письмо уже записано у другого клиента");
      return { key };
    }
    const lead = ref.kind === "lead" ? await tx.crmLead.findUnique({ where: { id: ref.id }, select: { place: { select: { salesState: { select: { doNotOffer: true } } } } } }) : null;
    if (deal.doNotContact || lead?.place?.salesState?.doNotOffer) throw new WorkDomainError("CONFLICT", "Клиент отмечен «Не беспокоить»");
    await tx.workActivity.create({
      data: {
        workItemId: deal.id, actorId: actor.id, type: "MESSAGE", channel: input.channel, direction: "OUTBOUND",
        body: input.text, occurredAt: now, requestKey: input.requestKey,
      },
    });
    // A client who is about to pay or has paid does not go back.
    if (deal.salesStage !== "PAYMENT_PENDING" && deal.salesStage !== "WON") await moveStage(tx, actor.id, deal, "OFFER_SENT");
    await tx.workItem.update({
      where: { id: deal.id },
      data: { nextAction: OFFER_REMINDER, dueAt: localWallClockToUtc(addDaysLocal(getLocalDateKey(now), REMIND_DAYS), "11:00") },
    });
    await audit(tx, actor.id, "ADD_ACTIVITY", "WorkItem", deal.id);
    return { key };
  });
}

/** «Не беспокоить» covers the letters and the claim line on the page of the place. */
async function setDoNotContact(tx: Tx, actor: Actor, requested: ClientRef, value: boolean) {
  const mark = (placeId: string) => tx.placeSalesState.upsert({
    where: { placeId }, create: { placeId, doNotOffer: value }, update: { doNotOffer: value },
  });
  if (requested.kind === "place") {
    // No lead and no deal for a place we are not going to write to.
    const place = await tx.place.findUnique({ where: { id: requested.id }, select: { id: true } });
    if (!place) throw new WorkDomainError("NOT_FOUND", "Место не найдено");
    await mark(place.id);
    await audit(tx, actor.id, "UPDATE", "PlaceSalesState", place.id);
    return;
  }
  const { ref, deal } = await openDeal(tx, actor, requested);
  await tx.workItem.update({ where: { id: deal.id }, data: { doNotContact: value } });
  if (ref.kind === "lead") {
    const lead = await tx.crmLead.findUnique({ where: { id: ref.id }, select: { placeId: true } });
    if (lead?.placeId) await mark(lead.placeId);
  }
  await audit(tx, actor.id, "UPDATE", "WorkItem", deal.id);
}

export async function logContact(actor: Actor, requested: ClientRef, input: z.infer<typeof logContactSchema>) {
  return prismaBase.$transaction(async (tx) => {
    const { deal } = await openDeal(tx, actor, requested);
    const replay = await tx.workActivity.findUnique({ where: { requestKey: input.requestKey }, select: { workItemId: true } });
    if (replay) {
      if (replay.workItemId !== deal.id) throw new WorkDomainError("CONFLICT", "Запись уже сохранена у другого клиента");
      return;
    }
    await tx.workActivity.create({
      data: {
        workItemId: deal.id, actorId: actor.id, type: input.type,
        body: input.text || "Не дозвонились, ответа нет.",
        channel: input.channel ?? null, direction: input.direction ?? null, contactName: input.contactName ?? null,
        outcome: input.outcome ?? null, occurredAt: input.occurredAt, requestKey: input.requestKey,
      },
    });

    const refused = input.outcome === "REFUSED";
    const talked = input.outcome === "AGREED" || input.outcome === "THINKING";
    if (refused) await moveStage(tx, actor.id, deal, "LOST", input.lostReason ?? "OTHER");
    else if (talked && (deal.salesStage === "FIRST_CONTACT" || deal.salesStage === "LOST")) {
      await moveStage(tx, actor.id, deal, "CONTACTED");
    }
    // A note leaves the plan alone unless it brings a new step; a refusal without a date clears it.
    if (input.next || refused) {
      await tx.workItem.update({
        where: { id: deal.id }, data: { nextAction: input.next?.text ?? null, dueAt: input.next?.at ?? null },
      });
    }
    await audit(tx, actor.id, "ADD_ACTIVITY", "WorkItem", deal.id);
  });
}

export async function changeClient(actor: Actor, requested: ClientRef, input: z.infer<typeof changeClientSchema>) {
  return prismaBase.$transaction(async (tx) => {
    if (input.action === "doNotContact") return setDoNotContact(tx, actor, requested, input.value);
    const { deal } = await openDeal(tx, actor, requested);
    if (input.action === "stage") {
      await moveStage(tx, actor.id, deal, input.stage, input.lostReason ?? null);
      // A refused client needs no call tomorrow; a date to come back is set separately.
      if (input.stage === "LOST" && deal.salesStage !== "LOST") {
        await tx.workItem.update({ where: { id: deal.id }, data: { nextAction: null, dueAt: null } });
      }
    } else {
      await tx.workItem.update({
        where: { id: deal.id },
        data: input.action === "next" ? { nextAction: input.next?.text ?? null, dueAt: input.next?.at ?? null }
          : { potentialAmountBYN: input.amount ? new Prisma.Decimal(input.amount) : null },
      });
    }
    await audit(tx, actor.id, "UPDATE", "WorkItem", deal.id);
  });
}

export async function addContactPerson(actor: Actor, requested: ClientRef, input: z.infer<typeof addContactSchema>) {
  return prismaBase.$transaction(async (tx) => {
    const { ref } = await lockClient(tx, actor, requested);
    if (await tx.crmContact.count({ where: linkOf(ref) }) >= 30) throw new WorkDomainError("CONFLICT", "У клиента уже 30 контактов");
    const same = await tx.crmContact.findFirst({ where: { ...linkOf(ref), name: input.name, ...input.contact }, select: { id: true } });
    if (same) return;
    const contact = await tx.crmContact.create({
      data: { ...linkOf(ref), name: input.name, role: input.role ?? null, ...input.contact },
    });
    await audit(tx, actor.id, "CREATE", "CrmContact", contact.id);
  });
}

/** Taking over the page is the answer to our letter: the deal goes on and the reminder about the letter is gone. */
export async function markOfferAccepted(tx: Tx, actorId: string, leadId: string) {
  await lockCrmLead(tx, leadId);
  const deal = await tx.workItem.findFirst({
    where: { kind: "SALES", leadId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, salesStage: true, completedAt: true, nextAction: true },
  });
  if (!deal) return;
  if (deal.salesStage === "OFFER_SENT" || deal.salesStage === "LOST") await moveStage(tx, actorId, deal, "CONTACTED");
  if (deal.nextAction === OFFER_REMINDER) await tx.workItem.update({ where: { id: deal.id }, data: { nextAction: null, dueAt: null } });
}

/** Called inside the payment transaction: a client we were selling to has paid. */
export async function markClientPaid(tx: Tx, actorId: string, businessId: string) {
  const deal = await tx.workItem.findFirst({
    where: { kind: "SALES", businessId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, salesStage: true, completedAt: true },
  });
  if (!deal || deal.salesStage === "WON") return;
  await moveStage(tx, actorId, deal, "WON");
}
