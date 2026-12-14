import { normalizePhoneToE164 } from "@/lib/phone/e164";
import type { EventFormData } from "./types";

export type OrganizerProfileRow = {
  id: string;
  name: string;
  unp: string | null;
  phone: string | null;
  website: string | null;
  instagram: string | null;
  /** Бизнес, к которому привязан организатор; только такой партнёр может править его контакты. */
  linkedBusinessId?: string | null;
};

/** Ответ GET /api/business/events/organizer-from-business. */
export type OrganizerFromBusinessResponse = {
  hasBusinessProfile: boolean;
  organizer: OrganizerProfileRow | null;
  /** Организатор последнего события этого бизнеса (если есть). */
  lastUsedOrganizer?: OrganizerProfileRow | null;
  business?: {
    id: string;
    name: string;
    legalName: string | null;
    unp?: string | null;
    phone?: string | null;
  };
};

export type OrganizerPrefillSource = "last_event" | "business_organizer" | "business_profile";

type OrganizerFields = Pick<
  EventFormData,
  | "organizerMode"
  | "organizerId"
  | "organizerName"
  | "organizerUnp"
  | "organizerPhone"
  | "organizerWebsite"
  | "organizerInstagram"
>;

export function organizerFieldsFromRow(row: OrganizerProfileRow): OrganizerFields {
  return {
    organizerMode: "existing",
    organizerId: row.id,
    organizerName: row.name,
    organizerUnp: row.unp ?? "",
    organizerPhone: normalizePhoneToE164(row.phone ?? ""),
    organizerWebsite: row.website ?? "",
    organizerInstagram: row.instagram ?? "",
  };
}

/**
 * Организатор по умолчанию для нового события партнёра:
 * 1) организатор последнего события бизнеса (партнёр ввёл его один раз),
 * 2) организатор, привязанный к бизнесу,
 * 3) данные бизнес-профиля (новый организатор будет создан при сохранении).
 */
export function pickOrganizerPrefill(
  response: OrganizerFromBusinessResponse | null | undefined,
): { source: OrganizerPrefillSource; fields: OrganizerFields } | null {
  if (!response?.hasBusinessProfile) return null;

  if (response.lastUsedOrganizer) {
    return { source: "last_event", fields: organizerFieldsFromRow(response.lastUsedOrganizer) };
  }
  if (response.organizer) {
    return { source: "business_organizer", fields: organizerFieldsFromRow(response.organizer) };
  }

  const b = response.business;
  const name = (b?.legalName || b?.name || "").trim();
  if (!b || !name) return null;
  return {
    source: "business_profile",
    fields: {
      organizerMode: "manual",
      organizerId: null,
      organizerName: name,
      organizerUnp: b.unp ?? "",
      organizerPhone: normalizePhoneToE164(b.phone ?? ""),
      organizerWebsite: "",
      organizerInstagram: "",
    },
  };
}

/**
 * Организатор, выбранный в форме, привязан к бизнесу партнёра — его контакты
 * можно обновить для всех событий. Сервер проверяет это же условие.
 */
export function findOwnBusinessOrganizer(
  response: OrganizerFromBusinessResponse | null | undefined,
  organizerId: string | null,
): OrganizerProfileRow | null {
  const businessId = response?.business?.id;
  if (!businessId || !organizerId) return null;
  const rows = [response?.organizer, response?.lastUsedOrganizer];
  return (
    rows.find((row): row is OrganizerProfileRow =>
      Boolean(row && row.id === organizerId && row.linkedBusinessId === businessId),
    ) ?? null
  );
}

/** Организатор в форме ещё не выбран и не введён. */
export function isOrganizerEmpty(data: Pick<EventFormData, "organizerId" | "organizerName">): boolean {
  return !data.organizerId && !data.organizerName.trim();
}

let cached: Promise<OrganizerFromBusinessResponse | null> | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 30_000;

/**
 * Один запрос на открытие визарда: префилл и шаг «Организатор» используют
 * один ответ. Короткий TTL, чтобы следующее созданное событие видело свежего
 * «последнего» организатора при клиентской навигации.
 */
export function loadOrganizerFromBusiness(): Promise<OrganizerFromBusinessResponse | null> {
  if (!cached || Date.now() - cachedAt > CACHE_TTL_MS) {
    cachedAt = Date.now();
    cached = fetch("/api/business/events/organizer-from-business", { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`organizer-from-business: ${response.status}`);
        return (await response.json()) as OrganizerFromBusinessResponse;
      })
      .catch((error) => {
        cached = null;
        throw error;
      });
  }
  return cached;
}

/** После правки организатора следующий шаг/визард должен получить свежие данные. */
export function invalidateOrganizerFromBusinessCache(): void {
  cached = null;
  cachedAt = 0;
}
