import { getPlaceWizardStepNumber } from "@/components/business/wizard/place/config";
import { stripHtml } from "@/lib/search/sanitizeSearchText";

export type ContentIssue = "description" | "photos" | "hours" | "contacts" | "age";
export type ContentPublicationKind = "place" | "event";
export type ContentRecommendation = {
  kind: ContentPublicationKind;
  id: string;
  title: string;
  issues: ContentIssue[];
};

export const CONTENT_ASSISTANT_BATCH = 30;

export const CONTENT_ISSUES: Record<ContentIssue, { title: string; explanation: string }> = {
  description: { title: "Дополните описание", explanation: "Расскажите родителям, что их ждёт и почему стоит прийти." },
  photos: { title: "Добавьте фотографии", explanation: "Покажите посетителям, чего ожидать от посещения." },
  hours: { title: "Укажите режим работы", explanation: "Укажите часы работы или посещение по предварительной записи." },
  contacts: { title: "Добавьте контакты", explanation: "Укажите удобный способ связи с вами." },
  age: { title: "Укажите подходящий возраст", explanation: "Помогите семьям понять, кому подходит публикация." },
};

type CommonContent = {
  description: string | null;
  agePolicy: string;
  ageTags: string[];
};
type PlaceContent = CommonContent & {
  images: { id: string }[];
  openingHoursId: string | null;
  phone: string | null;
  phone2: string | null;
  phone3: string | null;
  website: string | null;
  instagramHandle: string | null;
  instagramUrl: string | null;
};
type EventContent = CommonContent & {
  coverImageId: string | null;
  coverImageUrl: string | null;
  ageMinMonths: number | null;
  ageMaxMonths: number | null;
  ageLabel: string | null;
};

const hasText = (value: string | null) => Boolean(value?.trim());
const hasDescription = (value: string | null) => Boolean(value && stripHtml(value));
const needsAge = (value: CommonContent) => value.agePolicy === "UNKNOWN" && value.ageTags.length === 0;

// Reference rules mirrored by mamago_assistant_*_issues in the PostgreSQL projection.
// Integration tests check parity; change both when adding a quality rule.
export function getPlaceContentIssues(place: PlaceContent): ContentIssue[] {
  const issues: ContentIssue[] = [];
  if (!hasDescription(place.description)) issues.push("description");
  if (place.images.length === 0) issues.push("photos");
  if (!place.openingHoursId) issues.push("hours");
  if (![place.phone, place.phone2, place.phone3, place.website, place.instagramHandle, place.instagramUrl].some(hasText)) issues.push("contacts");
  if (needsAge(place)) issues.push("age");
  return issues;
}

export function getEventContentIssues(event: EventContent): ContentIssue[] {
  const issues: ContentIssue[] = [];
  if (!hasDescription(event.description)) issues.push("description");
  if (!event.coverImageId && !hasText(event.coverImageUrl)) issues.push("photos");
  if (needsAge(event) && event.ageMinMonths === null && event.ageMaxMonths === null && !hasText(event.ageLabel)) issues.push("age");
  return issues;
}

export function contentAssistantEditHref(kind: ContentPublicationKind, id: string, issue: ContentIssue): string {
  const placeStep = {
    description: "profile", photos: "photos", hours: "openingHours", contacts: "contacts", age: "profile",
  } as const;
  const eventStep = {
    description: "description", photos: "media", hours: "schedule", contacts: "contacts", age: "basics",
  } as const;
  const step = kind === "place" ? String(getPlaceWizardStepNumber(placeStep[issue])) : eventStep[issue];
  return `/editor/${kind}/${encodeURIComponent(id)}/edit?step=${encodeURIComponent(step)}&returnTo=%2Fbusiness%2Fdashboard`;
}

export function groupContentRecommendations(recommendations: ContentRecommendation[]) {
  return (Object.keys(CONTENT_ISSUES) as ContentIssue[]).flatMap((issue) => {
    const publications = recommendations.filter((item) => item.issues.includes(issue));
    return publications.length ? [{ issue, ...CONTENT_ISSUES[issue], publications }] : [];
  });
}
