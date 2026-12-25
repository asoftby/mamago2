import { getCurrentUser } from "@/lib/auth/server";
import { getDocumentHtml } from "@/server/services/billing/billingDocuments.service";

export const dynamic = "force-dynamic";

/** Printable invoice, act or offer. Invoices and acts are visible to the business owner and administrators. */
export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Войдите в кабинет", { status: 401 });
  const { kind, id } = await params;
  const html = await getDocumentHtml(kind, id, user);
  if (!html) return new Response("Документ не найден", { status: 404 });
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}
