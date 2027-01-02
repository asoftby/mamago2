import { NextResponse } from "next/server";
import { listPendingClaims } from "@/server/services/placeClaim.service";
import { handleStaffRequest } from "@/server/services/work/workHttp";

export async function GET(request: Request) {
  return handleStaffRequest(request, ["ADMIN", "MODERATOR"], async () => NextResponse.json({ claims: await listPendingClaims() }));
}
