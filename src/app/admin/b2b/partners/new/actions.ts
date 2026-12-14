"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { adminPath } from "@/lib/routing/surface";
import { createAdminBusinessDraft } from "@/server/business/adminBusinessDraft.service";

export async function createBusinessDraftAction(formData: FormData) {
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") redirect(adminPath("/b2b/partners"));

  const result = await createAdminBusinessDraft(admin.id, {
    ownerEmail: formData.get("ownerEmail"),
    name: formData.get("name"),
    unp: formData.get("unp"),
  });
  if (!result.ok) {
    redirect(`${adminPath("/b2b/partners/new")}?error=${result.code}`);
  }
  redirect(adminPath(`/b2b/partners/${result.businessId}`));
}
