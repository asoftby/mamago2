"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronRight, Search } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/Chip";
import { DataCard, DataCardHeader } from "@/components/ui/data-card-list";
import { Input } from "@/components/ui/input";
import { CLIENT_FILTERS, VERIFICATION_LABELS, crmClientPath, CRM_CLIENT_SEARCH_ENDPOINT, type ClientFilter } from "@/features/work/client360Model";
import type { CrmClientRegistryResult } from "@/features/work/client360Registry.server";

/** Поиск, три фильтра и карточки в две строки. Ищет сервер, по страницам. */
export function BusinessList({ initial }: { initial: CrmClientRegistryResult }) {
  const [result, setResult] = useState(initial);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const { clients, total, totalPages, filter, page } = result;

  async function load(query: string, nextFilter: ClientFilter, nextPage: number) {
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
    <div className="space-y-3" aria-busy={pending}>
      {/* POST: запрос поиска не должен попадать в адресную строку. */}
      <form method="post" action={CRM_CLIENT_SEARCH_ENDPOINT} autoComplete="off" className="relative md:max-w-md"
        onSubmit={(event) => { event.preventDefault(); void load(input, filter, 1); }}>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <Input
          type="search"
          enterKeyHint="search"
          aria-label="Поиск бизнеса"
          placeholder="Название, УНП или email"
          maxLength={100}
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            // Поле очистили — сразу возвращаем весь список.
            if (!event.target.value && search) void load("", filter, 1);
          }}
          className="pl-10"
        />
      </form>

      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {CLIENT_FILTERS.map((item) => (
          <Chip key={item.value} type="button" active={filter === item.value} aria-pressed={filter === item.value}
            className="shrink-0" disabled={pending} onClick={() => void load(search, item.value, 1)}>
            {item.label}
          </Chip>
        ))}
        {search ? <span className="shrink-0 text-sm text-gray-600">Найдено: {total}</span> : null}
      </div>

      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}

      {clients.length === 0 ? (
        <p className="rounded-lg border border-gray-200 bg-white px-4 py-8 text-center text-sm text-gray-600">Ничего не найдено</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {clients.map((client) => (
            <li key={client.id} className="min-w-0">
              <Link href={crmClientPath(client.id)}
                className="block h-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                <DataCard className="h-full transition-colors hover:bg-gray-50 active:bg-gray-100">
                  <DataCardHeader
                    title={
                      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                        <span className="truncate">{client.name}</span>
                        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-400" />
                      </span>
                    }
                    subtitle={[client.unp ? `УНП ${client.unp}` : null, client.owner.email].filter(Boolean).join(" · ")}
                    badge={client.operationalStatus !== "ACTIVE"
                      ? <span className="text-xs font-medium text-red-700">Отключён</span>
                      : client.verificationStatus !== "APPROVED"
                        ? <span className="text-xs font-medium text-amber-700">{VERIFICATION_LABELS[client.verificationStatus]}</span>
                        : null}
                  />
                </DataCard>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 ? (
        <nav className="flex items-center justify-between gap-3" aria-label="Страницы списка">
          <Button type="button" variant="outline" size="sm" disabled={pending || page === 1} onClick={() => void load(search, filter, page - 1)}>Назад</Button>
          <span className="text-sm text-gray-500">{page} из {totalPages}</span>
          <Button type="button" variant="outline" size="sm" disabled={pending || page === totalPages} onClick={() => void load(search, filter, page + 1)}>Вперёд</Button>
        </nav>
      ) : null}
    </div>
  );
}
