import { notFound } from "next/navigation";
import { DiscussionsModeration } from "@/features/discussions/admin/DiscussionsModeration";
import { DISCUSSIONS_ENABLED } from "@/features/discussions/enabled";

export default function DiscussionsModerationPage() {
  if (!DISCUSSIONS_ENABLED) notFound();
  return <DiscussionsModeration />;
}
