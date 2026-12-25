import Link from "next/link";
import { DEFAULT_CITY_HUB_PATH } from "@/lib/intent";

/**
 * Публичная страница про тарифы (доступна до одобрения бизнес-заявки;
 * защищённый /business/billing/plan редиректит на /business/verification).
 */
export default function BusinessPricingPage() {
  return (
    <div className="mx-auto min-h-screen max-w-xl space-y-4 px-5 py-10">
      <h1 className="text-[32px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#141210]">
        Тарифы для бизнеса
      </h1>
      <p className="text-[17px] leading-relaxed text-[#5C544B]">
        После прохождения модерации вы сможете управлять подпиской и оплатой в
        личном кабинете mamaGo Business.
      </p>
      <p className="rounded-[24px] bg-[#F6F1E9] p-5 text-[15px] leading-relaxed text-[#141210]">
        Условия подключения и продления тарифа уточняйте у поддержки — мы
        подберём формат под ваши площадки и публикации.
      </p>
      <Link
        href={DEFAULT_CITY_HUB_PATH}
        className="inline-flex h-14 w-full items-center justify-center rounded-full bg-primary text-[16px] font-semibold text-white"
      >
        На главную
      </Link>
    </div>
  );
}
