import type { Metadata } from "next";
import { getCityDisplayName } from "@/lib/city/cityDisplayNames";
import { eventLandingPath, isCleanEventLanding, type EventLanding } from "@/lib/discovery/eventLandings";
import { applyGlobalRobotsOverride } from "./globalNoindex";
import { getBaseUrl } from "@/lib/routing/cityPaths";

const COPY = {
  "new-year": {
    heading: (city: string) => `Новогодние события для детей в ${city}`,
    description: (city: string) => `Новогодняя афиша для семей в ${city}. Даты ёлок, праздничных спектаклей и других событий в программе сезона.`,
  },
  today: {
    heading: (city: string) => `Детская афиша на сегодня в ${city}`,
    description: (city: string) => `Куда сходить с детьми сегодня в ${city}. Время начала, места и условия посещения ближайших семейных событий.`,
  },
  tomorrow: {
    heading: (city: string) => `Куда сходить с детьми завтра в ${city}`,
    description: (city: string) => `Семейные события на завтра в ${city}. Спланируйте день по времени начала, возрасту и месту проведения.`,
  },
  weekend: {
    heading: (city: string) => `Куда сходить с детьми на выходных в ${city}`,
    description: (city: string) => `Афиша ближайших выходных в ${city}. Семейные события с датами, временем начала и условиями посещения.`,
  },
};

export function eventLandingHeading(city: string, landing: EventLanding): string {
  return COPY[landing].heading(getCityDisplayName(city));
}

export function eventLandingMetadata(city: string, landing: EventLanding, query: URLSearchParams, hasEvents: boolean): Metadata {
  return applyGlobalRobotsOverride({
    title: `${eventLandingHeading(city, landing)} — mamaGo`,
    description: COPY[landing].description(getCityDisplayName(city)),
    alternates: { canonical: `${getBaseUrl("BY")}${eventLandingPath(city, landing)}` },
    ...(hasEvents && isCleanEventLanding(query) ? {} : { robots: { index: false, follow: true } }),
  });
}
