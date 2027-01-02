import { cookies } from "next/headers";
import { getSessionCookieName } from "@/lib/auth/cookie";

/** Компания, открытая в кабинете. Только подсказка: доступ всегда проверяет членство. */
export const ACTIVE_BUSINESS_COOKIE_NAME =
  // DEV and PROD differ for the same reason as the session cookie: PROD sets Domain=.mamago.by.
  getSessionCookieName() === "mg_session" ? "mg_business" : "mg_dev_business";
export const ACTIVE_BUSINESS_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/** Null outside of a request: jobs, workers and scripts have no selected company. */
export async function readActiveBusinessId(): Promise<string | null> {
  try {
    const value = (await cookies()).get(ACTIVE_BUSINESS_COOKIE_NAME)?.value;
    return value && value.length <= 128 ? value : null;
  } catch (error) {
    // Everything else (e.g. Next's dynamic-rendering signal) must propagate.
    if (error instanceof Error && error.message.includes("outside a request scope")) return null;
    throw error;
  }
}
