import { Prisma } from "@prisma/client";
import { NON_CONTACT_CTA_ACTIONS } from "@/lib/business/publicationMetricCounts";

/** SQL-условие для "UserEvent" с алиасом e: из нажатий остаются только обращения к бизнесу. */
export const contactClicksOnlySql = Prisma.sql`NOT (e."eventType" = 'CTA_CLICK' AND LOWER(TRIM(COALESCE(e.meta->>'targetAction', ''))) IN (${Prisma.join(NON_CONTACT_CTA_ACTIONS)}))`;
