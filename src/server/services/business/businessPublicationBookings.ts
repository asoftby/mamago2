import type { Prisma, PublicationType } from "@prisma/client";
import prisma from "@/lib/prisma";

import { emptyPublicationBookingCounts, type PublicationBookingCounts } from "@/lib/business/publicationBookingCounts";

export async function getBusinessPublicationBookingCounts(params:{businessId:string;publications:Array<{entityType:PublicationType;entityId:string}>;range?:{start:Date;end:Date}}) {
  const conditions: Prisma.BookingRequestWhereInput[] = [];
  for (const entityType of ["EVENT","OFFER","PLACE"] as const) {
    const ids = params.publications.filter(p=>p.entityType===entityType).map(p=>p.entityId);
    if (!ids.length) continue;
    conditions.push({publicationType:entityType,...(entityType==="EVENT"?{activityId:{in:ids}}:entityType==="OFFER"?{offerId:{in:ids}}:{placeId:{in:ids}})});
  }
  const result = new Map<string,PublicationBookingCounts>();
  if (!conditions.length) return result;
  const rows = await prisma.bookingRequest.groupBy({
    by:["publicationType","activityId","offerId","placeId","status"],
    where:{businessId:params.businessId,source:null,OR:conditions,...(params.range?{createdAt:{gte:params.range.start,lte:params.range.end}}:{})},
    _count:{_all:true},
  });
  for (const row of rows) {
    const id = row.publicationType==="EVENT"?row.activityId:row.publicationType==="OFFER"?row.offerId:row.placeId;
    if (!id) continue;
    const key=row.publicationType+":"+id;
    const counts=result.get(key)??emptyPublicationBookingCounts();
    counts.requests+=row._count._all;
    if (row.status==="CONFIRMED" || row.status==="COMPLETED") counts.confirmed+=row._count._all;
    if (row.status==="COMPLETED") counts.completed+=row._count._all;
    result.set(key,counts);
  }
  return result;
}
