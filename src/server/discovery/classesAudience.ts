import "server-only";
import { loadFamilyPicksProfile } from "@/server/services/recommendations/familyPicks/profile";
import { GUEST_AUDIENCE, type ClassesAudience } from "./classesFamilyRanking";

/** Who «Занятия» is ranked for. Read per request; never put the result in a shared cache. */
export async function loadClassesAudience(userId: string | null, ageGroups: readonly string[]): Promise<ClassesAudience> {
  const guest = { ...GUEST_AUDIENCE, ageGroups };
  if (!userId) return guest;
  try {
    const { children } = await loadFamilyPicksProfile(userId);
    return {
      ageGroups,
      children: children.map((child) => ({
        birthDate: child.birthDate,
        birthPrecision: child.birthPrecision,
        interestSlugs: child.systemInterests.map((interest) => interest.interestSlug),
      })),
    };
  } catch (error) {
    // The profile only changes the order, so the public order is a safe fallback.
    console.error("[classesAudience] family profile unavailable, using the public order", error);
    return guest;
  }
}
