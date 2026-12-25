import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageSlide } from "@/components/shared/PageSlide";
import { getCurrentUser } from "@/lib/auth/server";
import { listPastPlanEntries } from "@/server/services/experience/pastPlanEntries.service";
import { VisitHistoryClient } from "./VisitHistoryClient";

export const metadata: Metadata = { title: "История визитов — mamaGo" };

export default async function VisitHistoryPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string | string[]; sort?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const page = typeof params?.page === "string" && /^[0-9]{1,2}$/.test(params.page) ? Math.min(50, Number(params.page)) : 0;
  const oldestFirst = params?.sort === "old";
  const { items, hasNext } = await listPastPlanEntries({ userId: user.id, page, oldestFirst });

  return (
    <PageSlide nested>
      <VisitHistoryClient entries={items} page={page} hasNext={hasNext} oldestFirst={oldestFirst} />
    </PageSlide>
  );
}
