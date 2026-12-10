import { prismaBase as db } from "@/lib/prisma";
import { planEventConsolidation, consolidateVerifiedEvent } from "@/server/services/events/eventConsolidation";

async function main(){
  const [mode,sourceId,targetId,adminId,...words]=process.argv.slice(2);
  if (!["plan","apply"].includes(mode)||!sourceId||!targetId||!adminId) throw new Error("Usage: event-consolidation.ts plan|apply SOURCE_ID TARGET_ID ADMIN_ID [reason]");
  const plan=await planEventConsolidation(sourceId,targetId,adminId);
  console.log(JSON.stringify(plan,null,2));
  if (mode==="apply") {
    await consolidateVerifiedEvent({sourceId,targetId,adminId,reason:words.join(" ")});
    console.log("Consolidated; original Activity and history retained");
  }
}
main().catch(e=>{console.error(e instanceof Error?e.message:"Consolidation failed");process.exitCode=1;}).finally(()=>db.$disconnect());
