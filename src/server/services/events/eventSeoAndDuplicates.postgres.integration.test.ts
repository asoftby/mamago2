import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, after } from "node:test";
import { prismaBase as db } from "@/lib/prisma";
import { capturePublishedEventSeoArchive, loadArchivedEventSeoPage, archivedEventSeoWhere, isDeletedEventPublicPath } from "./eventSeoHistory";
import { findBusinessEventSuggestions, assertNoDuplicateEventOccurrence, DuplicateEventOccurrenceError } from "../business/businessEventDuplicates";
import { deleteActivity } from "../activity.service";
import { approveActivity } from "../moderation.service";
import { getPublicActivityDetailWhere, getPublicListingActivityWhere } from "@/server/public/publicContentVisibility";
import sitemap from "@/app/sitemap";
import { generateActivitySlugFromTitle, updateActivitySlug } from "@/lib/slug/activitySlugService";

const url = process.env.DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Disposable localhost PostgreSQL required");
after(() => db.$disconnect());

test("archive SEO, duplicate scopes and permanent URL reservation", async () => {
  const marker = randomUUID();
  const slugMarker = marker.replace(/[0-9]/g, d=>String.fromCharCode(97+Number(d)));
  const owner = await db.user.create({ data: { email: `event-seo-owner-${marker}@example.invalid` } });
  const outsider = await db.user.create({ data: { email: `event-seo-other-${marker}@example.invalid` } });
  const business = await db.business.create({ data: { name: "SEO test", ownerUserId: owner.id } });
  const other = await db.business.create({ data: { name: "Other", ownerUserId: outsider.id } });
  await db.businessMember.create({ data: { businessId: business.id, userId: owner.id, role: "OWNER" } });
  const existingCountry = await db.country.findUnique({ where: { isoCode:"BY" } });
  const country = existingCountry ?? await db.country.create({ data: { name:"Belarus", slug:`by-${marker}`, isoCode:"BY", isActive:true } });
  const city = await db.city.create({ data: { name:"Test city", slug:`event-history-${slugMarker}`, countryId:country.id } });
  const place = await db.place.create({ data: { title:"Test venue", shortDesc:"Test venue", createdByUserId:owner.id, ownerBusinessId:business.id, cityId:city.id } });
  const otherPlace = await db.place.create({ data: { title:"Other venue", shortDesc:"Other venue", createdByUserId:outsider.id, ownerBusinessId:other.id, cityId:city.id } });
  const ids: string[] = [];
  const title = `Щелкунчик ${marker}`;
  const startsAt = new Date("2026-01-02T12:00:00Z");
  const create = async (slug:string, status:"DRAFT"|"PUBLISHED"|"ARCHIVED", start = startsAt, foreign=false) => {
    const row = await db.activity.create({ data: { title, slug, shortDesc:"Original public description", description:"Original reviewed description",
      cityId:city.id, ownerUserId: foreign ? outsider.id : owner.id, businessId: foreign ? other.id : business.id,
      placeId:foreign ? otherPlace.id : place.id, status, type:"EVENT", scheduleMode:"ONE_TIME",
      sessions:{ create:{ startsAt:start } },
    } });
    ids.push(row.id); return row;
  };
  try {
    const original = await create(`original-${marker}`,"PUBLISHED");
    const oldSlug = `old-${marker}`;
    await db.activitySlugHistory.create({ data:{ activityId:original.id, cityId:city.id, slug:oldSlug } });
    await db.$transaction(async tx => {
      await capturePublishedEventSeoArchive(tx,original.id);
      await tx.activity.update({ where:{id:original.id},data:{status:"ARCHIVED"} });
    });
    const previousEnv = process.env.APP_ENV;
    const previousIndexing = process.env.SITE_INDEXING_ENABLED;
    async function sitemapHas(path: string) {
      process.env.APP_ENV = "production";
      process.env.SITE_INDEXING_ENABLED = "true";
      try {
        return (await sitemap()).some(entry => new URL(entry.url).pathname === path);
      } finally {
        if (previousEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = previousEnv;
        if (previousIndexing === undefined) delete process.env.SITE_INDEXING_ENABLED; else process.env.SITE_INDEXING_ENABLED = previousIndexing;
      }
    }
    const originalPath = `/${city.slug}/events/${original.slug}`;
    assert.equal(await sitemapHas(originalPath),true,"indexed archive remains in sitemap");
    await db.eventSeoArchive.update({ where:{activityId:original.id},data:{seoRobots:"noindex,follow"} });
    assert.equal(await sitemapHas(originalPath),false,"noindex snapshot excluded");
    await db.eventSeoArchive.update({ where:{activityId:original.id},data:{seoRobots:null} });
    const archive = await loadArchivedEventSeoPage(city.slug,original.slug!);
    assert.equal(archive?.title,title);
    assert.equal((await loadArchivedEventSeoPage(city.slug,oldSlug))?.activityId,original.id);
    assert.equal(await db.activity.count({ where:{ id:original.id,...getPublicListingActivityWhere() } }),0);
    assert.equal(await db.activity.count({ where:{ id:original.id,...getPublicActivityDetailWhere() } }),0);
    // Restoring for editing never exposes unreviewed content or loses the previous URL.
    await db.activity.update({ where:{id:original.id},data:{status:"DRAFT",description:"Unreviewed edit"} });
    assert.equal((await db.eventSeoArchive.findFirst({where:{activityId:original.id,...archivedEventSeoWhere()}}))?.description,"Original reviewed description");
    assert.equal(await sitemapHas(originalPath),true,"restored draft keeps SEO snapshot in sitemap");
    await db.activity.update({ where:{id:original.id},data:{status:"ARCHIVED"} });
    await db.business.update({ where:{id:business.id},data:{operationalStatus:"DISABLED"} });
    assert.equal(await db.eventSeoArchive.count({where:{activityId:original.id,...archivedEventSeoWhere()}}),0);
    await db.business.update({ where:{id:business.id},data:{operationalStatus:"ACTIVE"} });

    const duplicate = await create(`duplicate-${marker}`,"DRAFT");
    const newDate = await create(`new-date-${marker}`,"DRAFT",new Date("2027-01-02T12:00:00Z"));
    const foreign = await create(`foreign-${marker}`,"PUBLISHED",startsAt,true);
    const matches = await findBusinessEventSuggestions(db,{businessId:business.id,title,excludeId:duplicate.id});
    assert.ok(matches.some(match=>match.id===original.id && match.status==="ARCHIVED"));
    assert.ok(matches.every(match=>match.id!==foreign.id && match.id!==duplicate.id));
    await assert.rejects(db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${business.id} FOR UPDATE`;
      await tx.activity.update({where:{id:duplicate.id},data:{status:"PENDING"}});
      await assertNoDuplicateEventOccurrence(tx,{id:duplicate.id,businessId:business.id});
    }), (e:unknown)=>e instanceof DuplicateEventOccurrenceError && e.eventId===original.id);
    assert.equal((await db.activity.findUniqueOrThrow({where:{id:duplicate.id}})).status,"DRAFT");
    await db.activity.update({where:{id:duplicate.id},data:{status:"PENDING"}});
    await assert.rejects(approveActivity(duplicate.id,owner.id), DuplicateEventOccurrenceError);
    assert.equal((await db.activity.findUniqueOrThrow({where:{id:duplicate.id}})).status,"PENDING");
    await db.activity.update({where:{id:duplicate.id},data:{status:"DRAFT"}});
    await assertNoDuplicateEventOccurrence(db,{id:newDate.id,businessId:business.id});
    await assertNoDuplicateEventOccurrence(db,{id:foreign.id,businessId:other.id});

    const neverPublic = await create(`private-${marker}`,"DRAFT");
    await db.$transaction(tx=>capturePublishedEventSeoArchive(tx,neverPublic.id));
    assert.equal(await db.eventSeoArchive.count({where:{activityId:neverPublic.id}}),0);
    await deleteActivity(original.id,owner);
    assert.equal(await db.eventSeoArchive.count({where:{activityId:original.id}}),0);
    assert.equal(await db.activity.count({where:{id:original.id}}),0);
    assert.equal(await db.deletedEventUrl.count({where:{activityId:original.id}}),3);
    assert.equal(await isDeletedEventPublicPath(city.slug,oldSlug),true);
    assert.equal(await isDeletedEventPublicPath(city.slug,original.slug!),true);
    assert.equal(await sitemapHas(originalPath),false,"manual deletion removes URL from sitemap");
    assert.notEqual(await updateActivitySlug(newDate.id,original.slug!),original.slug);
    assert.notEqual(await generateActivitySlugFromTitle(oldSlug,city.id),oldSlug);
  } finally {
    await db.deletedEventUrl.deleteMany({where:{activityId:{in:ids}}});
    await db.deletedEventPublication.deleteMany({where:{id:{in:ids}}});
    await db.searchDocument.deleteMany({where:{entityType:"activity",entityId:{in:ids}}});
    await db.activity.deleteMany({where:{id:{in:ids}}});
    await db.place.deleteMany({where:{id:{in:[place.id,otherPlace.id]}}});
    await db.business.deleteMany({where:{id:{in:[business.id,other.id]}}});
    await db.user.deleteMany({where:{id:{in:[owner.id,outsider.id]}}});
    await db.city.delete({where:{id:city.id}});
    if (!existingCountry) await db.country.delete({where:{id:country.id}});
  }
});
