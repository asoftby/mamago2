import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { Clock } from "lucide-react";
import Link from "next/link";
import { canManagePlaceAsync } from "@/lib/auth/placeAccess";

export default async function PlaceSubmittedPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ revision?: string }>;
}) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const { id } = await params;
  const { revision } = await searchParams;
  const isRevision = revision === "true";

  const place = await prisma.place.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      status: true,
      createdByUserId: true,
      ownerBusinessId: true,
    },
  });

  if (!place) {
    notFound();
  }

  if (!(await canManagePlaceAsync(user, place))) {
    redirect("/business/places");
  }

  const isNewSubmission = place.status === "PENDING" && !isRevision;
  const isRevisionSubmission = isRevision;

  return (
    <div className="min-h-screen bg-[#FBF8F4] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-[14px] shadow-lg p-8 text-center">
        <div className="mb-6">
          <Clock className="h-16 w-16 text-amber-500 mx-auto" />
        </div>

        <h1 className="text-2xl font-bold mb-2">
          {isRevisionSubmission
            ? "Изменения отправлены на модерацию"
            : "Публикация отправлена на модерацию"}
        </h1>

        <p className="text-muted-foreground mb-6">
          {isRevisionSubmission
            ? "Обновлённая публикация отправлена на повторную проверку. После одобрения изменения появятся на сайте."
            : "Мы проверим публикацию и сообщим вам, когда она появится на сайте."}
        </p>

        <div className="space-y-3">
          <Button variant="business" asChild className="w-full" size="lg">
            <Link href={isRevisionSubmission ? `/editor/place/${id}/edit` : "/business/places"}>
              {isRevisionSubmission ? "Вернуться к публикации" : "Перейти к списку мест"}
            </Link>
          </Button>

          <Button asChild variant="outline" className="w-full" size="lg">
            <Link href="/business/dashboard">На главную</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}