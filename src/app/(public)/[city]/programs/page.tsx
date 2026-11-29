import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import prisma from "@/lib/prisma";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { resolveActivityVertical } from "@/lib/public/publicVerticalResolver";
import { OfferCard } from "@/components/offers/OfferCard";
import { formatPriceFrom } from "@/lib/formatters/format-price";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";

interface ProgramsPageProps {
  params: Promise<{
    city: string;
  }>;
}

export async function generateMetadata({ params }: ProgramsPageProps): Promise<Metadata> {
  if (!isDeferredPublicFeatureEnabled("classes")) {
    return { title: "Страница не найдена", robots: { index: false, follow: false } };
  }
  const { city } = await params;

  // Find city
  const cityData = await findCityBySlug(city, { select: { name: true } });

  if (!cityData) {
    return {
      title: "Город не найден",
    };
  }

  const publicBase = getCanonicalPublicAppUrl();
  const cityName = cityData.name;

  return {
    title: `Занятия для детей в ${cityName} — mamaGo`,
    description: `Курсы, лагеря, секции и программы для детей в ${cityName}. Выбирайте занятия по возрасту, формату и интересам.`,
    openGraph: {
      title: `Занятия для детей в ${cityName}`,
      description: `Курсы, лагеря, секции и программы для детей в ${cityName}`,
      type: "website",
      url: `${publicBase}/${city}/classes`,
    },
    alternates: {
      // LX-11: the proxy 301s here; canonical points at the single classes listing.
      canonical: `${publicBase}/${city}/classes`,
    },
  };
}

export default async function ProgramsPage({ params }: ProgramsPageProps) {
  if (!isDeferredPublicFeatureEnabled("classes")) {
    notFound();
  }
  const { city } = await params;

  // Find city
  const cityData = await findCityBySlug(city, {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  });

  if (!cityData) {
    notFound();
  }

  // Fetch published PROGRAM offers
  const programs = await prisma.activity.findMany({
    where: {
      type: "OFFER",
      status: "PUBLISHED",
      // TODO: Add city filter when cityId is properly set on activities
    },
    select: {
      id: true,
      title: true,
      slug: true,
      shortDesc: true,
      coverImageUrl: true,
      priceFrom: true,
      ageLabel: true,
      type: true,
      place: {
        select: {
          title: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    take: 50,
  });

  // Filter only PROGRAM vertical activities
  const programActivities = programs.filter((activity) => {
    const vertical = resolveActivityVertical(activity.type, null);
    return vertical === "PROGRAM";
  });

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Занятия для детей в {cityData.name}
          </h1>
          <p className="mt-2 text-lg text-muted-foreground">
            Курсы, лагеря, секции и программы для детей. Выбирайте занятия по возрасту, формату и
            интересам.
          </p>
        </div>

        {/* Programs Grid */}
        {programActivities.length === 0 ? (
          <div className="rounded-2xl border border-border/60 bg-card p-12 text-center">
            <p className="text-muted-foreground">
              Пока нет доступных программ в {cityData.name}. Скоро здесь появятся лагеря, курсы и
              занятия для детей.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {programActivities.map((program, index) => {
              const href = `/${city}/programs/${program.slug || program.id}`;
              const metaLabel = [program.ageLabel, program.place?.title]
                .filter(Boolean)
                .join(" · ") || undefined;
              const priceLabel = program.priceFrom != null
                ? formatPriceFrom(program.priceFrom)
                : undefined;
              return (
                <AnalyticsCardViewTracker
                  key={program.id}
                  entityType="OFFER"
                  entityId={program.id}
                  vertical="EDUCATION"
                  citySlug={city}
                  meta={{ section: "programs" }}
                >
                  <OfferCard
                    id={program.id}
                    title={program.title}
                    href={href}
                    imageUrl={program.coverImageUrl}
                    dateLabel={metaLabel}
                    priceLabel={priceLabel}
                    imagePriority={index < 4}
                  />
                </AnalyticsCardViewTracker>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
