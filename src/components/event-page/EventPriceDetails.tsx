import { Ticket } from "@/components/icons/solar";
import { prepareRichContentHtml } from "@/components/content/richContentHtml";
import { BYN_SYMBOL, normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { isRichTextMeaningful } from "@/lib/richtext/utils";

// sanitize-html passes escaped text here, not tag attributes. Only the
// trusted currency span is added; user-controlled HTML stays allowlisted.
function renderPriceText(text: string): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  if (!match) return text;
  const [, leading, body, trailing] = match;
  const normalized = normalizeUiCurrencyText(body);
  if (!normalized.includes(BYN_SYMBOL)) return text;

  const currency = '<span role="img" aria-label="бел. руб." class="[font-family:nbrb] font-normal">' + BYN_SYMBOL + '</span>';
  return leading + normalized.split(BYN_SYMBOL).join(currency) + trailing;
}

export function prepareEventPriceDetailsHtml(content: string): string {
  return prepareRichContentHtml(content.replace(/\r\n/g, "\n"), renderPriceText);
}

export function EventPriceDetails({ html }: { html?: string | null }) {
  const safeHtml = prepareEventPriceDetailsHtml(html ?? "");
  if (!isRichTextMeaningful(safeHtml)) return null;

  return (
    <section className="border-t border-border/40 py-10" aria-label="Детали стоимости">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          <Ticket className="h-5 w-5 text-primary" aria-hidden="true" />
        </div>
        <h2 className="font-headline text-2xl font-bold text-foreground">Детали стоимости</h2>
      </div>
      <div
        className="min-w-0 break-words text-[15px] leading-relaxed text-foreground [&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_b]:font-semibold [&_em]:italic [&_i]:italic [&_u]:underline [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_li>p]:my-0 [&_a]:text-primary [&_a]:underline [&_h2]:my-3 [&_h2]:font-semibold [&_h3]:my-2 [&_h3]:font-semibold [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_hr]:my-3"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    </section>
  );
}
