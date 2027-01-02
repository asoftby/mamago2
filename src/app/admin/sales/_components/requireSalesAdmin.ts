import "server-only";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";

/** Contacts and deals of partners: administrators only, same rule as the API. */
export async function requireSalesAdmin() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/admin");
}
