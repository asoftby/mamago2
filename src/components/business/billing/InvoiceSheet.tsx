import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { formatPrice } from "@/lib/formatters/format-price";
import { getPagePublicUrl } from "@/lib/pagePublicUrl";
import { invoiceStamp, type Invoice } from "@/lib/billing/invoice";
import type { Seller } from "@/lib/billing/seller";
import { InvoiceActions } from "./InvoiceActions";

/** Only the invoice goes on paper, without the page around it. */
const PRINT = "@media print{body *:not(:has(#invoice)):not(#invoice):not(#invoice *){display:none!important}body,body :has(#invoice),#invoice{display:block!important;min-height:0!important;margin:0!important;padding:0!important;background:#fff!important}}";

function Party({ title, name, lines }: { title: string; name: string; lines: (string | false)[] }) {
  return (
    <div>
      <p className="text-[13px] text-[#6F675F]">{title}</p>
      <p className="text-[16px] font-semibold text-[#141210]">{name}</p>
      {lines.map(line => line && <p key={line} className="break-words text-[14px] text-[#141210]">{line}</p>)}
    </div>
  );
}

/** The document and its download button, the same in the cabinet and by the shared link. */
export function InvoiceSheet({ id, createdAt, invoice, seller }: { id: string; createdAt: Date; invoice: Invoice; seller: Seller }) {
  const { number, date } = invoiceStamp(id, createdAt);
  const total = renderCurrencyText(formatPrice(invoice.amount, { hideZero: true }), { iconSize: "digit" });
  const offerUrl = invoice.offer && getPagePublicUrl({ type: "LEGAL", slug: invoice.offer });

  return (
    <>
      <style>{PRINT}</style>
      <article id="invoice" className="space-y-5 rounded-2xl bg-white p-5 md:p-8">
        <h2 className="text-[20px] font-semibold leading-tight text-[#141210]">Счёт на оплату № {number} от {date}</h2>
        <Party title="Получатель" name={seller.name} lines={[
          "УНП " + seller.unp,
          seller.address,
          "Расчётный счёт: " + seller.bankAccount,
          "Банк: " + seller.bankName + ", БИК " + seller.bankCode,
          seller.email,
        ]} />
        <Party title="Плательщик" name={invoice.payer} lines={[Boolean(invoice.unp) && "УНП " + invoice.unp, invoice.address]} />
        <div className="border-t border-[#ECE6DD] pt-4">
          <div className="flex items-baseline justify-between gap-4 text-[16px] text-[#141210]">
            <span>{invoice.service}</span>
            <span className="shrink-0 tabular-nums">{total}</span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-4 text-[20px] font-semibold text-[#141210]">
            <span>К оплате</span>
            <span className="shrink-0 tabular-nums">{total}</span>
          </div>
        </div>
        <p className="text-[14px] text-[#6F675F]">Назначение платежа: оплата по счёту № {number} от {date}.</p>
        {offerUrl && (
          <p className="text-[14px] text-[#141210]">
            Оплата счёта означает принятие публичной оферты (редакция от {invoice.offerDate}):{" "}
            <a href={offerUrl} className="break-all font-medium underline">{offerUrl}</a>
          </p>
        )}
      </article>
      <InvoiceActions />
    </>
  );
}
