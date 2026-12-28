import { DISCUSSIONS_ENABLED } from "./enabled";
import { FIXTURE_TOPICS } from "./fixtures";

/** Until the server part exists the counter comes from the fictional examples (dev only). */
export const DISCUSSIONS_COUNT = DISCUSSIONS_ENABLED ? FIXTURE_TOPICS.length : 0;

/** Sample rating so the card line can be judged on the local copy. Never in production or tests. */
export const REPUTATION_SAMPLE = process.env.NODE_ENV === "development" ? { rating: 4.8, reviewsCount: 12 } : null;
