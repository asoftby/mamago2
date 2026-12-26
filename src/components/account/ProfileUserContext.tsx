"use client";

import { createContext, useContext } from "react";
import type { AccountMenuUser } from "@/lib/account/types";

export type ProfileUser = AccountMenuUser & { canBill?: boolean };

const ProfileUserContext = createContext<ProfileUser | null>(null);

/** Данные страницы «Профиль» берём из layout кабинета — без отдельных запросов. */
export function ProfileUserProvider({ user, children }: { user: ProfileUser; children: React.ReactNode }) {
  return <ProfileUserContext.Provider value={user}>{children}</ProfileUserContext.Provider>;
}

export const useProfileUser = () => useContext(ProfileUserContext);
