"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { adminPath } from "@/lib/routing/surface";
import {
  approveBusinessAccessRequest,
  BusinessAccessRequestReviewError,
  rejectBusinessAccessRequest,
} from "@/server/business/businessAccessRequest.service";

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    redirect(adminPath("/b2b/access-requests"));
  }
  return user;
}

async function reviewAccessRequestAction(
  formData: FormData,
  review: typeof approveBusinessAccessRequest,
) {
  const user = await requireAdmin();
  const requestId = String(formData.get("requestId") ?? "");
  const detailPath = adminPath(`/b2b/access-requests/${requestId}`);
  try {
    await review(requestId, user.id);
  } catch (error) {
    if (!(error instanceof BusinessAccessRequestReviewError)) throw error;
    if (error.code === "MEMBERSHIP_REVOKED") redirect(`${detailPath}?membership=revoked`);
    if (error.code !== "REQUEST_NOT_PENDING") throw error;
  }

  revalidatePath(detailPath);
  revalidatePath(adminPath("/b2b/access-requests"));
  redirect(detailPath);
}

export async function approveAccessRequestAction(formData: FormData) {
  await reviewAccessRequestAction(formData, approveBusinessAccessRequest);
}

export async function rejectAccessRequestAction(formData: FormData) {
  await reviewAccessRequestAction(formData, rejectBusinessAccessRequest);
}
