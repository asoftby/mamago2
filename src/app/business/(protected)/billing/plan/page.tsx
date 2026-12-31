import { redirect } from "next/navigation";
import { BUSINESS_BILLING_HREF } from "@/lib/business/navigation";

/** Тариф и баланс живут на одном экране; старые ссылки ведут туда. */
export default function BillingPlanPage() {
  redirect(`${BUSINESS_BILLING_HREF}?open=pro`);
}
