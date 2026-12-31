"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useBookingsMenuBadge } from "@/components/business/bookings/useBookingsMenuBadge";
import { useMenuBadges } from "./useMenuBadges";

const Badges = createContext({ bookings: 0, messages: 0, reviews: 0 });

/** Счётчики «ждут вас»: один запрос на боковое меню и нижнюю панель. */
export function BusinessMenuBadgesProvider({ children }: { children: ReactNode }) {
  const bookings = useBookingsMenuBadge();
  const { messages, reviews } = useMenuBadges();
  return <Badges.Provider value={{ bookings, messages, reviews }}>{children}</Badges.Provider>;
}

export const useBusinessMenuBadges = () => useContext(Badges);
