import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { requireSettingsContext } from "@/lib/settings/resolveSettingsContext";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { OnboardingForm } from "@/app/business/onboarding/OnboardingForm";
import { CompanyRequisitesForm } from "@/components/business/CompanyRequisitesForm";

const subjectLabels: Record<string, string> = {
  COMPANY: "Юридическое лицо",
  SOLE_PROPRIETOR: "Индивидуальный предприниматель",
  SELF_EMPLOYED_NPD: "Самозанятый (НПД)",
  UNSPECIFIED: "Не уточнена",
};

const moderationLabels: Record<string, string> = {
  DRAFT: "Черновик",
  PENDING: "На проверке",
  APPROVED: "Подтверждено",
  REJECTED: "Отклонено",
  NEEDS_INFO: "Требуется уточнение",
};

const registryLabels: Record<string, string> = {
  PENDING: "Ожидает проверки",
  VERIFIED: "Данные подтверждены",
  NAME_MISMATCH: "Название не совпадает с реестром",
  INACTIVE: "Регистрация недействительна",
  NOT_FOUND: "Запись не найдена",
  LOOKUP_FAILED: "Не удалось проверить",
};

const npdLabels: Record<string, string> = {
  REVIEW_REQUIRED: "Ожидает проверки",
  CONFIRMED: "Регистрация НПД подтверждена",
  NOT_FOUND: "Регистрация НПД не найдена",
  UNAVAILABLE: "Не удалось проверить",
};

function displayStatus(value: string | null | undefined, labels: Record<string, string>) {
  return (value && labels[value]) || "Статус уточняется";
}

export default async function BusinessCompanySettingsPage() {
  const context = await requireSettingsContext({ requestedScope: "BUSINESS" });
  const user = context.viewer;
  const currentUser = await getCurrentUser();
  const business = await getMyBusiness(user.id);
  if (!business) redirect("/business/onboarding");

  const isOwner = business.ownerUserId === user.id;
  const isNpd = business.subjectType === "SELF_EMPLOYED_NPD";
  const lastCheckedAt = isNpd ? business.npdCheckedAt : business.unpLastCheckedAt;
  const legalName = business.registrationFullName || business.legalName;
  const registryStatus = isNpd ? business.npdCheckStatus : business.unpVerificationStatus;
  const verified = business.verificationStatus === "APPROVED" && registryStatus === (isNpd ? "CONFIRMED" : "VERIFIED");

  return (
    <SettingsScaffold
      context={context}
      title="Реквизиты"
      currentSectionId="company"
      maxWidthClassName="max-w-3xl"
    >
      <section>
        <dl className="divide-y divide-[#EFE9DF]">
          {(
            [
              ["Название", business.name],
              ...(legalName && !business.name.includes(legalName) ? [[isNpd ? "ФИО" : "Юр. название", legalName]] : []),
              ["Форма", displayStatus(business.subjectType, subjectLabels)],
              ["УНП", business.unp || "Не указан"],
              // Всё подтверждено — одна строка, иначе показываем, что именно ждёт проверки.
              ...(verified
                ? [["Проверка", lastCheckedAt ? `Пройдена ${lastCheckedAt.toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" })}` : "Пройдена"]]
                : [
                    ["Проверка mamaGo", displayStatus(business.verificationStatus, moderationLabels)],
                    [isNpd ? "Проверка НПД" : "Проверка в реестре", displayStatus(registryStatus, isNpd ? npdLabels : registryLabels)],
                  ]),
            ] as [string, string][]
          ).map(([label, value]) => (
            <div key={label} className="flex min-h-12 items-center justify-between gap-4 py-2 text-[15px]">
              <dt className="shrink-0 text-[#6F675F]">{label}</dt>
              <dd className="min-w-0 break-words text-right font-medium text-[#141210]">{value}</dd>
            </div>
          ))}
        </dl>
        {isOwner && business.verificationStatus === "APPROVED" && (
          <details className="border-t border-[#EFE9DF]">
            <summary className="flex min-h-14 cursor-pointer items-center text-[16px] font-semibold text-[#0369A1]">
              Изменить регистрационные данные
            </summary>
            <p className="my-4 text-sm text-[#5C544B]">
              После отправки изменённых данных потребуется повторная модерация.
              На время проверки доступ к публикации может быть ограничен.
            </p>
            <OnboardingForm
              registrationChangeMode
              currentUserId={user.id}
              initialData={{
                subjectType: business.subjectType,
                registrationFullName: business.registrationFullName,
                legalName: business.legalName ?? undefined,
                unp: business.unp ?? undefined,
                phone: business.phone,
                contactPhoneVerifiedAt: business.contactPhoneVerifiedAt?.toISOString(),
              }}
              accountPhoneE164={user.phoneE164}
              accountPhoneVerifiedAt={user.phoneVerifiedAt}
              businessContactVerifiedPhoneE164={currentUser?.businessContactVerifiedPhoneE164 ?? null}
              businessContactPhoneVerifiedAt={currentUser?.businessContactPhoneVerifiedAt?.toISOString() ?? null}
            />
          </details>
        )}
      </section>
      {isOwner ? (
        <CompanyRequisitesForm />
      ) : (
        <p className="text-[14px] text-[#8a8179]">
          Реквизиты может изменить только владелец бизнес-аккаунта.
        </p>
      )}
    </SettingsScaffold>
  );
}
