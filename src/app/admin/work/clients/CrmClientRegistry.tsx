"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Search, ChevronRight, Building2 } from "lucide-react";
import { formatAdminDate, formatAdminNumber } from "@/lib/admin/formatRu";
import { CLIENT_FILTERS, VERIFICATION_LABELS, crmClientPath, CRM_CLIENT_SEARCH_ENDPOINT, type ClientFilter } from "@/features/work/client360Model";
import type { CrmClientRegistryResult } from "@/features/work/client360Registry.server";

export function CrmClientRegistry({ initial }: { initial: CrmClientRegistryResult }) {
  const [result, setResult] = useState(initial);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const { clients, total, totalPages, filter, page } = result;

  async function searchClients(query: string, nextFilter: ClientFilter, nextPage: number) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const response = await fetch(CRM_CLIENT_SEARCH_ENDPOINT, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ search: query.trim(), filter: nextFilter, page: nextPage }),
      });
      if (!response.ok) throw new Error("Search failed");
      setResult(await response.json() as CrmClientRegistryResult);
      setSearch(query.trim());
    } catch {
      setError("Не удалось загрузить список. Повторите поиск.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <main className="space-y-5 px-4 pb-8 pt-5 sm:px-6 sm:pt-7 xl:px-8">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="text-xs font-medium text-emerald-700">CRM / Клиенты</div>
          <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-gray-950">Клиенты</h1>
          <p className="mt-1 text-sm text-gray-500">Реальные бизнес-аккаунты mamaGo, без повторного ввода данных.</p>
        </div>
        <div className="text-sm text-gray-500">Найдено: <strong className="text-gray-900">{formatAdminNumber(total, 0)}</strong></div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm sm:p-4">
        <form method="post" action={CRM_CLIENT_SEARCH_ENDPOINT} autoComplete="off" onSubmit={(event) => {
          event.preventDefault();
          void searchClients(input, filter, 1);
        }} className="flex items-center gap-2">
          <label className="relative flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <span className="sr-only">Поиск клиента</span>
            <input
              type="search"
              disabled={pending}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              autoComplete="off"
              maxLength={100}
              placeholder="Название, УНП, контакт или email"
              className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            />
          </label>
          <button type="submit" disabled={pending} className="rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800">Найти</button>
        </form>
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
        <nav aria-label="Фильтр клиентов" className="mt-4 flex flex-wrap gap-2">
          {CLIENT_FILTERS.map((item) => (
            <button
              type="button"
              disabled={pending}
              key={item.value}
              onClick={() => void searchClients(search, item.value, 1)}
              aria-current={filter === item.value ? "page" : undefined}
              className={filter === item.value
                ? "rounded-full bg-gray-900 px-3 py-1.5 text-xs font-medium text-white"
                : "rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-200"}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-label="Реестр клиентов" aria-busy={pending}>
        {clients.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <Building2 className="mx-auto h-8 w-8 text-gray-300" />
            <p className="mt-3 text-sm text-gray-500">Клиентов по этим условиям не найдено.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm">
              <thead className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Бизнес</th>
                  <th scope="col" className="px-4 py-3 font-medium">Верификация</th>
                  <th scope="col" className="px-4 py-3 font-medium">Тариф</th>
                  <th scope="col" className="px-4 py-3 font-medium">Объекты</th>
                  <th scope="col" className="px-4 py-3 font-medium">Обновлён</th>
                  <th scope="col" className="w-10 px-4 py-3"><span className="sr-only">Открыть</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {clients.map((client) => {
                  const subscription = client.billingAccount?.subscriptions[0];
                  return (
                    <tr key={client.id} className="hover:bg-gray-50/60">
                      <td className="px-5 py-4">
                        <Link href={crmClientPath(client.id)} className="font-semibold text-gray-950 hover:text-emerald-700">
                          {client.name}
                        </Link>
                        <div className="mt-1 text-xs text-gray-500">{client.owner.email}</div>
                        {client.unp && <div className="mt-0.5 text-xs text-gray-400">УНП {client.unp}</div>}
                      </td>
                      <td className="px-4 py-4">
                        <span className={client.verificationStatus === "APPROVED"
                          ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"
                          : client.verificationStatus === "PENDING" || client.verificationStatus === "NEEDS_INFO"
                            ? "rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700"
                            : "rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600"}>
                          {VERIFICATION_LABELS[client.verificationStatus]}
                        </span>
                        {client.operationalStatus !== "ACTIVE" && (
                          <p className="mt-2 text-xs text-red-600">Доступ отключён</p>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <div className="font-medium text-gray-800">{subscription?.plan.name ?? (client.billingAccount?._count.subscriptions ? "Есть просроченный период" : "Без активной подписки")}</div>
                        {subscription && Boolean(client.billingAccount?._count.subscriptions) && (
                          <div className="mt-1 text-xs text-amber-700">Есть просроченный период</div>
                        )}
                        {client.billingAccount && (
                          <div className="mt-1 text-xs text-gray-500">
                            Рекламный баланс: {formatAdminNumber(client.billingAccount.depositBalance)} {client.billingAccount.currency}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4 text-gray-600">
                        {client._count.places} мест · {client._count.activities} активностей
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-gray-500">{formatAdminDate(client.updatedAt)}</td>
                      <td className="px-4 py-4">
                        <Link href={crmClientPath(client.id)} aria-label={"Открыть клиента " + client.name} className="inline-flex rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900">
                          <ChevronRight className="h-4 w-4" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {totalPages > 1 && (
        <nav className="flex items-center justify-between gap-3" aria-label="Страницы клиентов">
          <button type="button" onClick={() => void searchClients(search, filter, page - 1)}
            disabled={pending || page === 1}
            className={page === 1 ? "pointer-events-none text-sm text-gray-300" : "text-sm font-medium text-emerald-700 hover:underline"}>
            Назад
          </button>
          <span className="text-xs text-gray-500">Страница {page} из {totalPages}</span>
          <button type="button" onClick={() => void searchClients(search, filter, page + 1)}
            disabled={pending || page === totalPages}
            className={page === totalPages ? "pointer-events-none text-sm text-gray-300" : "text-sm font-medium text-emerald-700 hover:underline"}>
            Вперёд
          </button>
        </nav>
      )}
    </main>
  );
}
