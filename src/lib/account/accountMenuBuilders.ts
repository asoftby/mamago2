import {
  CalendarDatesIcon,
  CalendarIcon,
  ChatIcon,
  LightbulbIcon,
  SettingsIcon,
  UsersIcon,
} from "@/components/icons/solar";
import type { AccountMenuUser } from "@/lib/account/types";
import { mapFamilyRoleToLabel } from "@/lib/account/mapFamilyRoleToLabel";
import type { AccountMode } from "@/contexts/AccountModeContext";
import type { AccountMenuRow } from "@/components/account/types";
import type { AccountDropdownModel } from "@/components/account/AccountDropdown.types";

export const isAdminRole = (role: string) => role === "ADMIN" || role === "MODERATOR";

/**
 * Публичный сайт + личный кабинет /me: меню в шапке (режим personal или business).
 */
export function buildPublicSiteAccountModel(input: {
  user: AccountMenuUser;
  mode: AccountMode;
  initials: string;
  onNavigate: () => void;
  onGoToAdminAccount: () => void;
  onGoToBusinessAccount: () => void;
  onSwitchMode: (next: AccountMode) => void;
  onGoToHome: () => void;
  onGoToPersonalAccount: () => void;
  onGoToPersonalIdeas: () => void;
  onGoToPersonalPlan: () => void;
  onGoToPersonalBookings: () => void;
  onGoToPersonalDirect: () => void;
  onGoToPersonalRoutes: () => void;
  onGoToSettings: () => void;
  onGoToBusinessDashboard: () => void;
  onGoToBusinessRoot: () => void;
  onGoToBusinessPublications: () => void;
  onGoToBusinessBookings: () => void;
  onGoToBusinessClients: () => void;
  onGoToBusinessAnalytics: () => void;
  onGoToBusinessPromotion: () => void;
  onGoToBusinessBilling: () => void;
  hasBusinessProfile: boolean;
  businessBalanceBYN?: number;
  onLogout: () => void | Promise<void>;
  loggingOut: boolean;
}): AccountDropdownModel {
  const {
    user,
    mode,
    initials,
    onNavigate,
    onGoToAdminAccount,
    onSwitchMode,
    onGoToPersonalAccount,
    onGoToPersonalIdeas,
    onGoToPersonalPlan,
    onGoToPersonalBookings,
    onGoToPersonalDirect,
    onGoToSettings,
    onGoToBusinessBilling,
    onGoToBusinessAccount,
    hasBusinessProfile,
    businessBalanceBYN,
    onLogout,
    loggingOut,
  } = input;

  const emailPrefix = user.email?.split("@")[0] ?? user.email ?? "";
  const displayName = user.displayName?.trim() || emailPrefix;
  const roleRu = mapFamilyRoleToLabel(user.familyRole ?? undefined);
  const personaSubtitle = roleRu || null;

  const header = {
    email: user.email,
    displayName,
    initials,
    roleLabel: null as string | null,
    avatarUrl: user.avatarUrl ?? null,
    personaSubtitle,
  };

  if (mode === "personal") {
    const mainItems: AccountMenuRow[] = [
      {
        key: "account",
        type: "button",
        label: "Моя семья",
        icon: UsersIcon,
        activeHref: "/me",
        activeExact: true,
        onClick: () => {
          onGoToPersonalAccount();
        },
      },
      {
        key: "ideas",
        type: "button",
        label: "Мои идеи и коллекции",
        icon: LightbulbIcon,
        activeHref: "/me/ideas",
        onClick: () => {
          onGoToPersonalIdeas();
        },
      },
      {
        key: "plan",
        type: "button",
        label: "Мой план",
        icon: CalendarDatesIcon,
        activeHref: "/me/plan",
        onClick: () => {
          onGoToPersonalPlan();
        },
      },
      {
        key: "bookings",
        type: "button",
        label: "Мои записи",
        icon: CalendarIcon,
        activeHref: "/me/bookings",
        onClick: () => {
          onGoToPersonalBookings();
        },
      },
      {
        key: "direct",
        type: "button",
        label: "Мои сообщения",
        icon: ChatIcon,
        activeHref: "/me/direct",
        onClick: () => {
          onGoToPersonalDirect();
        },
      },
      // "Мои маршруты" скрыт до релиза раздела.
      {
        key: "settings",
        type: "button",
        label: "Настройки",
        icon: SettingsIcon,
        activeHref: "/me/settings",
        onClick: () => {
          onGoToSettings();
        },
      },
    ];

    return {
      header,
      mainItems,
      onGoToAdmin: isAdminRole(user.role) ? onGoToAdminAccount : undefined,
      mode,
      onSwitchMode,
      businessModeAvailable: hasBusinessProfile,
      ctaBlock: hasBusinessProfile
        ? undefined
        : user.businessVerificationStatus === "PENDING"
          ? {
              variant: "pending" as const,
              title: "Ваша заявка на проверке",
            }
          : {
              variant: "connect" as const,
              title: "Нужен бизнес-профиль?",
              actionLabel: "Подключить бизнес",
              onAction: () => {
                onGoToBusinessAccount();
              },
            },
      onLogout,
      logoutMode: "fetch",
      loggingOut,
      onNavigate,
    };
  }

  // business mode
  return {
    header: { ...header, displayName: user.businessName?.trim() || displayName },
    // Настройки бизнеса (/business/settings) отдельны от личных (/me/settings):
    // onGoToSettings в режиме business ведёт на поверхность business.
    mainItems: [
      {
        key: "settings",
        type: "button",
        label: "Настройки",
        icon: SettingsIcon,
        activeHref: "/settings",
        onClick: () => {
          onGoToSettings();
        },
      },
    ],
    onGoToAdmin: isAdminRole(user.role) ? onGoToAdminAccount : undefined,
    mode,
    onSwitchMode,
    businessModeAvailable: true,
    businessBalanceBYN,
    onTopUpBalance: () => {
      onGoToBusinessBilling();
    },
    onLogout,
    logoutMode: "fetch",
    loggingOut,
    onNavigate,
  };
}

/**
 * Админка: переключатель режимов (Личный / Бизнес / Админ) + выход (form POST).
 */
export function buildAdminAccountModel(input: {
  userEmail: string;
  userDisplayName?: string | null;
  initials: string;
  goToPersonalAccount: () => void;
  goToAdminHome: () => void;
  goToBusinessAccount?: () => void;
  onNavigate: () => void;
}): AccountDropdownModel {
  const { userEmail, userDisplayName, initials, goToPersonalAccount, goToAdminHome, goToBusinessAccount, onNavigate } = input;

  return {
    header: {
      email: userEmail,
      displayName: userDisplayName?.trim() || (userEmail.split("@")[0] ?? userEmail),
      initials,
      roleLabel: "Администратор",
      avatarUrl: null,
    },
    mainItems: [],
    onSwitchMode: (next) => {
      if (next === "business") goToBusinessAccount?.();
      else goToPersonalAccount();
    },
    businessModeAvailable: Boolean(goToBusinessAccount),
    onGoToAdmin: goToAdminHome,
    logoutMode: "form",
    loggingOut: false,
    onNavigate,
  };
}

/**
 * Business surface: меню в шапке бизнес-кабинета.
 * Тонкая обёртка над buildPublicSiteAccountModel с mode="business" —
 * сохраняет текущее поведение, но даёт явную точку входа для business surface.
 */
export function buildBusinessAccountModel(input: {
  user: AccountMenuUser;
  initials: string;
  onNavigate: () => void;
  onGoToAdminAccount: () => void;
  onGoToBusinessAccount: () => void;
  onSwitchMode: (next: AccountMode) => void;
  onGoToHome: () => void;
  onGoToPersonalAccount: () => void;
  onGoToPersonalIdeas: () => void;
  onGoToPersonalPlan: () => void;
  onGoToPersonalBookings: () => void;
  onGoToPersonalDirect: () => void;
  onGoToPersonalRoutes: () => void;
  onGoToSettings: () => void;
  onGoToBusinessDashboard: () => void;
  onGoToBusinessRoot: () => void;
  onGoToBusinessPublications: () => void;
  onGoToBusinessBookings: () => void;
  onGoToBusinessClients: () => void;
  onGoToBusinessAnalytics: () => void;
  onGoToBusinessPromotion: () => void;
  onGoToBusinessBilling: () => void;
  hasBusinessProfile: boolean;
  businessBalanceBYN?: number;
  onLogout: () => void | Promise<void>;
  loggingOut: boolean;
}): AccountDropdownModel {
  return buildPublicSiteAccountModel({ ...input, mode: "business" });
}
