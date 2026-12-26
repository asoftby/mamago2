import { getCurrentUser } from "@/lib/auth/server";
import { redirect } from "next/navigation";
import { billingOwner } from "@/server/services/billing/cabinet";

export default async function BillingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || !(await billingOwner(user.id))) redirect("/business/dashboard");
  return <div className="mx-auto max-w-2xl">{children}</div>;
}
