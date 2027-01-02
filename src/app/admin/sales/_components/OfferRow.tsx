import Link from "next/link";
import { OFFER_REASON_LABELS } from "@/features/sales/offer";
import { salesDay, salesPath } from "@/features/sales/model";
import { buttonVariants } from "@/components/ui/button";
import type { SalesClientRow } from "@/server/services/sales/salesQueries";
import { OfferTag } from "./StageTag";

const ACTIONS: Partial<Record<SalesClientRow["status"], string>> = { need: "Письмо", claim: "Проверить" };

function detail({ status, article, remindAt, lastContactAt, contact }: SalesClientRow): string {
  if (status === "claim") return "Заявка на место ждёт проверки";
  if (status === "wait" && lastContactAt) return `Отправлено: ${salesDay(lastContactAt)}${remindAt ? `, напомнить: ${salesDay(remindAt)}` : ""}`;
  if (status === "need" && article) return `Статья вышла: ${salesDay(article.at)}`;
  return [contact, lastContactAt ? `последний контакт: ${salesDay(lastContactAt)}` : null].filter(Boolean).join(" · ");
}

/** One client in a list: who it is, why to write and what to do now. */
export function OfferRow({ client, showStatus = true }: { client: SalesClientRow; showStatus?: boolean }) {
  return (
    <li>
      <Link href={salesPath(`/${client.key}`)} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4 hover:bg-[#FBF8F4]">
        <span className="min-w-0 flex-[1_1_240px]">
          <span className="block break-words text-sm font-semibold text-[#141210]">{client.name}</span>
          <span className="block break-words text-sm text-[#141210]">
            {OFFER_REASON_LABELS[client.reason]}{client.article ? `: «${client.article.title}»` : ""}
          </span>
          <span className="block break-words text-xs text-[#6F675F]">{detail(client)}</span>
        </span>
        {showStatus ? <OfferTag status={client.status} /> : null}
        {/* The whole row is the link; this is how it looks as a button. */}
        <span aria-hidden className={buttonVariants({ variant: "outline", className: "rounded-full" })}>{ACTIONS[client.status] ?? "Открыть"}</span>
      </Link>
    </li>
  );
}
