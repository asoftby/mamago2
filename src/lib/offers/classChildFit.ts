import { getAgeOption } from "@/lib/config/ages";
import type { ClassCardGroup } from "./classCard";

export function classGroupFitsAge(group: Pick<ClassCardGroup, "ageGroups">, age: number): boolean {
  return group.ageGroups.some((key) => {
    const option = getAgeOption(key);
    return Boolean(option) && age >= option!.minAge && age <= option!.maxAge;
  });
}
