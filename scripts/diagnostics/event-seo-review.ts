import { prismaBase as db } from "@/lib/prisma";
import { capturePublishedEventSeoArchive, listEventPublicAddresses } from "@/server/services/events/eventSeoHistory";
import { collectExactEventSearchConsole, eventAddressHash } from "@/server/services/events/eventSeoDeletionReview";

async function main() {
  const [mode,id,adminId,...rest] = process.argv.slice(2);
  if (!["check","approve-traffic","restore-archive"].includes(mode) || !id || !adminId) {
    throw new Error("Usage: event-seo-review.ts check|approve-traffic|restore-archive EVENT_ID ADMIN_ID [reason/evidence]");
  }
  if (!await db.user.findFirst({where:{id:adminId,role:"ADMIN"},select:{id:true}})) throw new Error("ADMIN required");
  const event = await db.activity.findFirst({where:{id,type:"EVENT"},select:{id:true,status:true}});
  if (!event || !["ARCHIVED","DRAFT"].includes(event.status)) throw new Error("Expected archived or restored draft event");
  const evidence = rest.join(" ").trim();
  if (mode==="restore-archive") {
    if (event.status!=="ARCHIVED" || evidence.length<20) throw new Error("Require archived event and independently verified public content evidence");
    await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${id} FOR UPDATE`;
      if (await tx.eventSeoArchive.findUnique({where:{activityId:id}})) throw new Error("Historical snapshot already exists");
      await capturePublishedEventSeoArchive(tx,id,{verifiedArchiveBy:adminId,evidence});
      if (!await tx.eventSeoArchive.findUnique({where:{activityId:id}})) throw new Error("Archive verification failed");
    });
    console.log("Historical snapshot restored after explicit verification; no status change");
    return;
  }
  const addresses = await listEventPublicAddresses(db,id);
  const paths = addresses.map(a=>a.path);
  const review = await collectExactEventSearchConsole(paths);
  if (mode==="approve-traffic" && evidence.length<20) throw new Error("Explicit traffic loss reason required");
  await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Activity" WHERE id = ${id} FOR UPDATE`;
    const current = await tx.activity.findUnique({where:{id},select:{status:true}});
    if (!current || current.status!==event.status ||
      eventAddressHash((await listEventPublicAddresses(tx,id)).map(a=>a.path))!==review.addressHash) throw new Error("Event changed during check");
    const data = {...review,trafficApprovedBy:mode==="approve-traffic"?adminId:null,trafficApprovalReason:mode==="approve-traffic"?evidence:null};
    await tx.eventSeoDeletionReview.upsert({where:{activityId:id},create:{activityId:id,...data},update:data});
  });
  console.log(JSON.stringify({checkedAt:review.checkedAt,startDate:review.startDate,endDate:review.endDate,clicks:review.clicks,impressions:review.impressions,urls:paths.length,approved:mode==="approve-traffic"}));
}
main().catch(error=>{console.error(error instanceof Error ? error.message : "SEO review failed");process.exitCode=1;}).finally(()=>db.$disconnect());
