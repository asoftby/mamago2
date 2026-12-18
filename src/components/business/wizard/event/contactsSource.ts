import { normalizePhoneToE164 } from "@/lib/phone/e164";
import type { EventContactSource, EventFormData, SocialLink } from "./types";

type ContactSourceInput = Pick<
  EventFormData,
  | "contactSource"
  | "contactMode"
  | "venueKind"
  | "placeId"
  | "organizerPhone"
  | "organizerWebsite"
  | "organizerInstagram"
>;

export type ResolvedEventContacts = {
  source: EventContactSource;
  /** `inherit` — публичная страница берёт контакты площадки. */
  mode: "inherit" | "override";
  phone: string;
  phoneLabel: string | null;
  phone2: string | null;
  phone2Label: string | null;
  phone3: string | null;
  phone3Label: string | null;
  website: string;
  socialLinks: SocialLink[];
};

export function organizerHasContacts(data: Pick<EventFormData, "organizerPhone" | "organizerWebsite" | "organizerInstagram">): boolean {
  return Boolean(
    data.organizerPhone?.trim() || data.organizerWebsite?.trim() || data.organizerInstagram?.trim(),
  );
}

export function canInheritPlaceContacts(data: Pick<EventFormData, "venueKind" | "placeId">): boolean {
  return data.venueKind === "PLACE" && Boolean(data.placeId);
}

function instagramUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return `https://instagram.com/${value.replace(/^@/, "")}`;
}

/**
 * Откуда событие берёт контакты.
 * Явный выбор пользователя (contactSource) сохраняется. Без выбора (новое
 * событие): организатор, если у него есть контакты, иначе площадка, иначе свои.
 */
export function effectiveContactSource(data: ContactSourceInput): EventContactSource {
  const chosen = data.contactSource;
  if (chosen === "organizer" && organizerHasContacts(data)) return "organizer";
  if (chosen === "place" && canInheritPlaceContacts(data)) return "place";
  if (chosen === "custom") return "custom";
  if (chosen) {
    // Выбранный источник больше недоступен (сменили организатора или место).
    return "custom";
  }
  if (organizerHasContacts(data)) return "organizer";
  if (canInheritPlaceContacts(data) && data.contactMode !== "override") return "place";
  return "custom";
}

export function organizerContactFields(
  data: Pick<EventFormData, "organizerPhone" | "organizerWebsite" | "organizerInstagram">,
): Omit<ResolvedEventContacts, "source" | "mode"> {
  const instagram = instagramUrl(data.organizerInstagram ?? "");
  return {
    phone: normalizePhoneToE164(data.organizerPhone ?? ""),
    phoneLabel: null,
    phone2: null,
    phone2Label: null,
    phone3: null,
    phone3Label: null,
    website: data.organizerWebsite?.trim() ?? "",
    socialLinks: instagram ? [{ id: "organizer-instagram", network: "instagram", url: instagram }] : [],
  };
}

/** Контакты, которые уйдут в сохранение и в превью шага. */
export function resolveEventContacts(data: EventFormData): ResolvedEventContacts {
  const source = effectiveContactSource(data);
  if (source === "organizer") {
    return { source, mode: "override", ...organizerContactFields(data) };
  }
  return {
    source,
    mode: source === "place" ? "inherit" : "override",
    phone: data.phone,
    phoneLabel: data.phoneLabel,
    phone2: data.phone2,
    phone2Label: data.phone2Label,
    phone3: data.phone3,
    phone3Label: data.phone3Label,
    website: data.website,
    socialLinks: data.socialLinks,
  };
}
