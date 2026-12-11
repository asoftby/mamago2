import "@/styles/price-notes.css";

/**
 * Публичный блок «Сколько это стоит». HTML уже санитайзен на сервере
 * (withEventPagePriceData → buildPublicPriceNotesHtml), оформление — общий
 * price-notes.css, тот же, что в редакторе.
 */
export function EventPriceNotes({ html }: { html: string }) {
  return (
    <div className="rounded-xl border border-[rgba(20,18,16,0.14)] bg-white px-5 py-5 md:px-6">
      <div className="price-notes" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
