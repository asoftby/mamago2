import { Prisma } from "@prisma/client";
import { prismaBase as db, searchIndexer } from "@/lib/prisma";
import { resolveCanonicalActivityBusinessId } from "@/lib/auth/activityAccess";
import { exactDuplicateOccurrence } from "@/lib/events/eventDuplicatePolicy";
import { getPublicActivityDetailWhere } from "@/server/public/publicContentVisibility";
import { buildActivityDependencyItems, loadActivityRelationCounts } from "../contentDependencySummary.service";
import { listEventPublicAddresses, reserveDeletedEventUrls } from "./eventSeoHistory";
import { syncEventHomeStories } from "@/server/stories/homeStoryItems";

const select = {
  id:true, type:true, status:true, title:true, cityId:true, placeId:true, businessId:true,
  ownerUserId:true, organizerId:true, eventCategoryId:true, format:true, scheduleMode:true,
  bookingEnabled:true, place:{select:{ownerBusinessId:true}},
  venue:{select:{placeId:true,kind:true,cityId:true,title:true,addressLine:true}},
  sessions:{where:{withdrawnAt:null},select:{id:true,startsAt:true,title:true,source:true,buyUrl:true,priceMinCents:true,priceMaxCents:true,isSaleOpen:true},orderBy:{startsAt:"asc"}},
} satisfies Prisma.ActivitySelect;

type Row = Prisma.ActivityGetPayload<{select:typeof select}>;
function location(row: Row) {
  const placeId = row.venue?.placeId ?? row.placeId;
  return placeId ? `place:${placeId}` : null;
}
function identity(row: Row) {
  return {title:row.title,organizerId:row.organizerId,categoryId:row.eventCategoryId,locationKey:location(row),starts:row.sessions.map(s=>s.startsAt)};
}
function occurrences(row: Row) {
  return row.sessions.map(({startsAt,title,buyUrl,priceMinCents,priceMaxCents,isSaleOpen}) =>
    JSON.stringify([startsAt.toISOString(),title??"",buyUrl??"",priceMinCents,priceMaxCents,isSaleOpen])).sort();
}

async function verify(tx: Prisma.TransactionClient, sourceId:string,targetId:string,adminId:string) {
  if (sourceId===targetId) throw new Error("Событие не может ссылаться на себя");
  if (!(await tx.user.findFirst({where:{id:adminId,role:"ADMIN"},select:{id:true}}))) throw new Error("Требуется администратор");
  const [source,target] = await Promise.all([
    tx.activity.findUnique({where:{id:sourceId},select}),
    tx.activity.findUnique({where:{id:targetId},select}),
  ]);
  if (!source || !target || source.type!=="EVENT" || target.type!=="EVENT" ||
      source.status!=="ARCHIVED" || target.status!=="PUBLISHED") throw new Error("Нужны архивный дубль и опубликованная основная карточка");
  const sourceScope = resolveCanonicalActivityBusinessId(source,source.place);
  const targetScope = resolveCanonicalActivityBusinessId(target,target.place);
  if (!sourceScope || sourceScope!==targetScope || source.businessId!==target.businessId ||
      source.cityId!==target.cityId || !source.cityId || source.placeId!==target.placeId ||
      source.format!==target.format || source.scheduleMode!==target.scheduleMode ||
      source.bookingEnabled || target.bookingEnabled || !exactDuplicateOccurrence(identity(source),identity(target)) ||
      JSON.stringify(occurrences(source))!==JSON.stringify(occurrences(target)) ||
      source.sessions.some(s=>s.source!==null) || target.sessions.some(s=>s.source!==null)) {
    throw new Error("Нет достаточного подтверждения полной эквивалентности карточек и сеансов");
  }
  if (!(await tx.activity.findFirst({where:{AND:[{id:targetId},getPublicActivityDetailWhere()]},select:{id:true}}))) throw new Error("Основная карточка недоступна публично");
  const counts = await loadActivityRelationCounts(sourceId,tx);
  const blocking = buildActivityDependencyItems(counts).filter(item=>item.blocking);
  if (blocking.length) throw new Error("Требуется индивидуальный перенос связанных данных: "+blocking.map(i=>i.label).join(", "));
  if (await tx.eventConsolidation.findFirst({where:{OR:[{sourceActivityId:{in:[sourceId,targetId]}},{targetActivityId:sourceId}]},select:{sourceActivityId:true}})) throw new Error("Цепочки и повторные объединения запрещены");
  const addresses = await listEventPublicAddresses(tx,sourceId);
  const targetAddresses = await listEventPublicAddresses(tx,targetId);
  if (!addresses.length || !targetAddresses.length || addresses.some(a=>targetAddresses.some(b=>a.path===b.path))) throw new Error("Конфликт публичных адресов");
  return {source,target,addresses,targetAddresses,counts};
}

export async function planEventConsolidation(sourceId:string,targetId:string,adminId:string) {
  return db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const plan = await verify(tx,sourceId,targetId,adminId);
    return {source:{id:sourceId,title:plan.source.title,urls:plan.addresses.map(a=>a.path)},
      target:{id:targetId,title:plan.target.title,urls:plan.targetAddresses.map(a=>a.path)},
      preservedSourceSessions:plan.source.sessions.length,blocking:[]};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
}

export async function consolidateVerifiedEvent(input:{sourceId:string;targetId:string;adminId:string;reason:string}) {
  const {sourceId,targetId,adminId,reason}=input;
  if (reason.trim().length<20 || reason.length>2000) throw new Error("Требуется обоснование ручного объединения");
  await db.$transaction(async tx=>{
    // Deterministic parent lock order. Nothing is physically removed from either event.
    for (const id of [sourceId,targetId].sort()) await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${id} FOR UPDATE`;
    const plan = await verify(tx,sourceId,targetId,adminId);
    // A redirect preserves search intent; require the operator's reviewed choice, not a title-only match.
    await reserveDeletedEventUrls(tx,sourceId,targetId);
    await tx.eventConsolidation.create({data:{sourceActivityId:sourceId,targetActivityId:targetId,reviewedByUserId:adminId,reason:reason.trim()}});
    await tx.activity.update({where:{id:sourceId},data:{status:"DELETED"}});
    await tx.searchDocument.deleteMany({where:{entityType:"activity",entityId:sourceId}});
    await tx.homeStoryItem.updateMany({where:{sourceType:"EVENT",sourceId,status:"ACTIVE"},data:{status:"INACTIVE",inactiveReason:"Дубль объединён с основной публикацией"}});
    // Guard against accidental history loss: original Activity, sessions, analytics, media are retained.
    if (!plan.source.sessions.length) throw new Error("Не найдено расписание исходного события");
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  await searchIndexer.upsertActivity(sourceId);
  await syncEventHomeStories(sourceId);
}
