"use client";

import { useRouter } from "next/navigation";
import { CabinetTiles, type Cabinet } from "@/components/account/CabinetTiles";
import { isAdminRole } from "@/lib/account/accountMenuBuilders";
import { resolveHasBusinessProfile } from "@/lib/account/isBusinessAccountRole";
import type { AccountMenuUser } from "@/lib/account/types";
import { navigateToSurface } from "@/lib/routing/clientNavigation";

const PATHS = { public: "/me", business: "/dashboard", admin: "/profile" } as const;

/** Группы на странице «Профиль» отделены друг от друга одинаково. */
export const PROFILE_GROUP = "mt-4 border-t border-[#EDE9E3] pt-4";

export function profileCabinets(current: Cabinet, user: AccountMenuUser): Cabinet[] {
  const targets: Cabinet[] = ["public"];
  if (resolveHasBusinessProfile({ role: user.role, hasApprovedBusinessProfile: user.hasApprovedBusinessProfile })) targets.push("business");
  if (isAdminRole(user.role)) targets.push("admin");
  return targets.filter((target) => target !== current);
}

export function ProfileCabinets({ current, user }: { current: Cabinet; user: AccountMenuUser }) {
  const router = useRouter();
  const targets = profileCabinets(current, user);
  if (!targets.length) return null;
  return (
    <div className={PROFILE_GROUP}>
      <CabinetTiles targets={targets} onOpen={(target) => navigateToSurface(router, { targetSurface: target, targetPath: PATHS[target] })} />
    </div>
  );
}
