/**
 * Application fields a guest typed before «Войти и отправить заявку»: login leaves the page,
 * so they are kept for this tab only (they hold a name and a phone) and for a short time.
 */
export type GuestReviewForm = {
  date: string;
  timeFrom: string;
  timeTo: string;
  children: string;
  adults: string;
  name: string;
  phone: string;
  wishes: string;
  address?: string;
};

const FIELDS = ["date", "timeFrom", "timeTo", "children", "adults", "name", "phone", "wishes"] as const;
/** Long enough to register and confirm, short enough not to leave a phone in a forgotten tab. */
const TTL_MS = 30 * 60 * 1000;

function storageKey(citySlug: string): string {
  return "mamago:party-review:form:" + citySlug;
}

export function saveGuestReviewForm(citySlug: string, form: GuestReviewForm, now = Date.now()): void {
  try {
    sessionStorage.setItem(storageKey(citySlug), JSON.stringify({ at: now, form }));
  } catch { /* Storage is optional. */ }
}

export function readGuestReviewForm(citySlug: string, now = Date.now()): GuestReviewForm | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(citySlug)) ?? "null");
    if (!saved) return null;
    const valid = typeof saved.at === "number" && now - saved.at < TTL_MS &&
      FIELDS.every((field) => typeof saved.form?.[field] === "string");
    if (valid) return saved.form as GuestReviewForm;
    forgetGuestReviewForm(citySlug);
  } catch { /* Storage is optional. */ }
  return null;
}

export function forgetGuestReviewForm(citySlug: string): void {
  try { sessionStorage.removeItem(storageKey(citySlug)); } catch { /* Storage is optional. */ }
}
