import type { BirthdayGuestsGroup } from "../../types/birthday";

/**
 * Step 2 asks for a range; step 5 needs a number. The upper bound keeps venue capacity honest.
 * "15+" has no upper bound, so the parent types the exact count.
 */
export function childrenCountFromGuestsGroup(group: BirthdayGuestsGroup | null | undefined): number | null {
  switch (group) {
    case "up5": return 5;
    case "5-10": return 10;
    case "10-15": return 15;
    default: return null;
  }
}

export const GUESTS_GROUP_LABELS: Record<BirthdayGuestsGroup, string> = {
  up5: "до 5",
  "5-10": "5–10",
  "10-15": "10–15",
  "15plus": "15+",
};
