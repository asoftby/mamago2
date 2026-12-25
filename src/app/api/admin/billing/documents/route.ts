import type { NextRequest } from "next/server";
import { changeDocuments } from "@/server/services/billing/billingDocuments.service";
import { handleAdminProMutation } from "@/server/services/billing/adminProRoute";

export function POST(request: NextRequest) {
  return handleAdminProMutation(request, changeDocuments);
}
