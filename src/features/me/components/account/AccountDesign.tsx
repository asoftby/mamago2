"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AccountPage } from "@/components/account/AccountPage";
import { AddParticipantModal, type ParticipantChildData } from "@/components/children/AddParticipantModal";
import { ChatIcon, ChevronRightIcon, ClockIcon, LightbulbIcon, LogoutIcon, NoteEditIcon, PencilIcon, PlusIcon, QuestionIcon, SettingsIcon, UsersIcon } from "@/components/icons/solar";
import { AccountRow, ACCOUNT_ROW } from "@/components/account/AccountRow";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { PERSONA_TINTS } from "@/features/city-home/lib/homeFamily";
import { resolveHasBusinessProfile } from "@/lib/account/isBusinessAccountRole";
import { useProfileDropdownHandlers } from "@/lib/account/useProfileDropdownHandlers";
import { isAdminRole } from "@/lib/account/accountMenuBuilders";

export type AccountFamilyMember = {
  key: string;
  initial: string;
  /** Adult only: children have no photo by product decision. */
  avatarUrl?: string | null;
  name: string;
  /** Строка под именем: «6 лет, праздник в феврале» или что любит взрослый. */
  hint: string;
  /** "me" — текущий взрослый (правка через editAdult); "child" — ребёнок (childData). */
  kind: "me" | "child";
  /** Полные данные ребёнка для модалки правки. */
  childData?: ParticipantChildData;
};

export type AccountDesignProps = {
  family: AccountFamilyMember[];
  /** Есть ли экран «Семья» (взрослые и приглашения): false при выключенных флагах. */
  hasFamilyPage?: boolean;
};

const CIRCLE = "flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full text-[22px] font-semibold";

const ROWS = [
  { href: "/me/bookings", label: "Мои записи", Icon: NoteEditIcon },
  { href: "/me/ideas", label: "Идеи и коллекции", Icon: LightbulbIcon },
  { href: "/me/direct", label: "Мои сообщения", Icon: ChatIcon },
  { href: "/me/settings", label: "Настройки", Icon: SettingsIcon },
  { href: "https://t.me/shapovalovalexey", label: "Помощь", Icon: QuestionIcon },
];

/** «Профиль»: семья, разделы, отдельный блок для бизнеса. */
export function AccountDesign({ family, hasFamilyPage }: AccountDesignProps) {
  const router = useRouter();
  const [member, setMember] = useState<AccountFamilyMember | "new" | null>(null);
  const editing = member === "new" ? null : member;

  return (
    <AccountPage title="Профиль" className="max-w-xl px-6 py-3 sm:px-6 lg:px-6 lg:py-10">
      <ul className="space-y-2">
        {family.map((m, index) => (
          <li key={m.key}>
            <button type="button" className={ACCOUNT_ROW} aria-label={`Изменить: ${m.name}`} onClick={() => setMember(m)}>
              <span className="flex min-w-0 items-center gap-4">
                {m.kind === "me" && m.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.avatarUrl} alt="" className={`${CIRCLE} object-cover`} />
                ) : (
                  <span className={CIRCLE} style={PERSONA_TINTS[(m.kind === "me" ? 0 : index + 1) % PERSONA_TINTS.length]}>{m.initial}</span>
                )}
                <span className="min-w-0">
                  <span className="block truncate">{m.name}</span>
                  <span className="block truncate text-[14px] font-normal text-[#6F675F]">{m.hint}</span>
                </span>
              </span>
              <PencilIcon className="mr-1 h-5 w-5 shrink-0 text-[#6F675F]" />
            </button>
          </li>
        ))}
        <li>
          <button type="button" className={`${ACCOUNT_ROW} justify-start gap-4`} onClick={() => setMember("new")}>
            <span className={`${CIRCLE} border-2 border-dashed border-[#EF8759] bg-[#FFF6F1] text-[#EF8759]`}>
              <PlusIcon className="h-6 w-6" />
            </span>
            Добавить ещё
          </button>
        </li>
      </ul>

      <nav aria-label="Разделы профиля" className="mt-5">
        {hasFamilyPage ? <AccountRow href="/me/family" label="Семья и доступ" Icon={UsersIcon} /> : null}
        {ROWS.map((row) => <AccountRow key={row.href} {...row} />)}
      </nav>

      <AccountActions />

      <AddParticipantModal
        isOpen={member !== null}
        onClose={() => { setMember(null); router.refresh(); }}
        childData={editing?.kind === "child" ? editing.childData : undefined}
        editAdult={editing?.kind === "me"}
        childOnly={editing?.kind !== "me"}
      />
    </AccountPage>
  );
}

/** Бизнес, админка и выход: те же переходы, что и в меню профиля. */
function AccountActions() {
  const user = useFamilyPersona()?.menuUser;
  const [loggingOut, setLoggingOut] = useState(false);
  const handlers = useProfileDropdownHandlers({ user, loggingOut, setLoggingOut, closeMenu: () => {} });
  if (!user) return null;
  const hasBusiness = resolveHasBusinessProfile({ role: user.role, hasApprovedBusinessProfile: user.hasApprovedBusinessProfile });
  const pending = !hasBusiness && user.businessVerificationStatus === "PENDING";

  return (
    <>
      <section aria-label="Для бизнеса" className="mt-5 rounded-3xl bg-[#E0F2FE] p-5">
        <h2 className="text-[18px] font-semibold text-[#141210]">Для бизнеса</h2>
        {!pending && (
          <p className="mt-1 text-[15px] text-[#4B5A66]">
            {hasBusiness ? "Ваши предложения, заявки и клиенты." : "Расскажите семьям о своих занятиях и событиях."}
          </p>
        )}
        {pending ? (
          <button type="button" onClick={handlers.onGoToBusinessAccount}
            className="relative mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white px-10 text-[16px] font-semibold text-[#6F675F] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2">
            <ClockIcon className="h-5 w-5" />
            Заявка на проверке
            <ChevronRightIcon className="absolute right-4 h-5 w-5 text-[#0369A1]" />
          </button>
        ) : (
          <button type="button" onClick={hasBusiness ? handlers.onGoToBusinessDashboard : handlers.onGoToBusinessAccount}
            className="mt-4 min-h-12 w-full rounded-full bg-[#0369A1] px-5 text-[16px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2">
            {hasBusiness ? "Открыть кабинет" : "Подключить"}
          </button>
        )}
        {pending && <p className="mt-2 text-center text-[13px] text-[#4B5A66]">Обычно 1–2 рабочих дня.</p>}
      </section>

      <div className="mt-3">
        {isAdminRole(user.role) && (
          <button type="button" className={ACCOUNT_ROW} onClick={handlers.onGoToAdminAccount}>Админ-панель</button>
        )}
        <button type="button" className={`${ACCOUNT_ROW} justify-start gap-4 text-[#6F675F]`} disabled={loggingOut} onClick={() => void handlers.onLogout()}>
          <LogoutIcon className="h-6 w-6 shrink-0" />
          Выйти
        </button>
      </div>
    </>
  );
}
