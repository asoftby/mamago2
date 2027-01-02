import type { NextRequest } from "next/server";
import { confirmInvoicePayment } from "@/server/services/billing/adminPro.service";
import { handleAdminProMutation } from "@/server/services/billing/adminProRoute";

export function POST(request: NextRequest) {
  return handleAdminProMutation(request, confirmInvoicePayment);
}
