"use client";

import { SUBMIT } from "@/components/business/shared/modalFields";

/** The browser's own print dialog saves the PDF: no server rendering, no extra library. */
export function InvoiceActions() {
  return (
    <button type="button" onClick={() => window.print()} className={SUBMIT}>
      Скачать счёт
    </button>
  );
}
