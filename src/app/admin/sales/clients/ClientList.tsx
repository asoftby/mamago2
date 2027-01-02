"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Search } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/input";
import { CLIENT_LIST_FILTERS, CLIENT_LIST_FILTER_LABELS, salesDay, salesPath, type ClientListFilter } from "@/features/sales/model";
import type { SalesClientList } from "@/server/services/sales/salesQueries";
import { StageTag, Tag } from "../_components/StageTag";
import { salesRequest } from "../_components/useSalesAction";

export function ClientList({ initial }: { initial: SalesClientList }) {
  const [result, setResult] = useState(initial);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const { clients, total, totalPages, filter, page, search } = result;

  async function load(next: { search: string; filter: ClientListFilter; page: number }) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      setResult(await salesRequest<SalesClientList>("/sales/clients/search", next));
    } catch {
      setError("Не удалось загрузить список. Повторите поиск.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <div className="space-y-3" aria-busy={pending}>
      <form method="post" autoComplete="off" className="relative md:max-w-md"
        onSubmit={(event) => { event.preventDefault(); void load({ search: input, filter, page: 1 }); }}>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6F675F]" />
        <Input type="search" enterKeyHint="search" aria-label="Поиск клиента" placeholder="Название, телефон, контакт или УНП"
          maxLength={100} value={input} className="pl-10"
          onChange={(event) => {
            setInput(event.target.value);
            if (!event.target.value && search) void load({ search: "", filter, page: 1 });
          }} />
      </form>
      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {CLIENT_LIST_FILTERS.map((item) => (
          <Chip key={item} type="button" className="shrink-0" active={filter === item} aria-pressed={filter === item} disabled={pending}
            onClick={() => void load({ search, filter: item, page: 1 })}>{CLIENT_LIST_FILTER_LABELS[item]}</Chip>
        ))}
        <span role="status" className="shrink-0 text-sm text-[#6F675F]">{total}</span>
      </div>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      {clients.length === 0 ? (
        <p className="rounded-2xl bg-[#F6F1E9] p-4 text-sm text-[#141210]">Никого не нашли.</p>
      ) : (
        <ul className="divide-y divide-[#ECE6DD] rounded-2xl border border-[#ECE6DD] bg-white">
          {clients.map((client) => (
            <li key={client.key}>
              <Link href={salesPath(`/${client.key}`)} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4 hover:bg-[#FBF8F4]">
                <span className="min-w-0 flex-[1_1_240px]">
                  <span className="block break-words text-sm font-semibold text-[#141210]">{client.name}</span>
                  {client.contact ? <span className="block break-words text-sm text-[#6F675F]">{client.contact}</span> : null}
                  <span className="block text-xs text-[#6F675F]">{client.lastContactAt ? `Последний контакт: ${salesDay(client.lastContactAt)}` : "Контактов не было"}</span>
                </span>
                {client.proUntil ? <Tag className="bg-green-50 text-green-700">PRO</Tag> : client.registered ? null : <Tag>Не зарегистрирован</Tag>}
                <StageTag stage={client.stage} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 ? (
        <nav className="flex items-center justify-between gap-3" aria-label="Страницы списка">
          <Button type="button" variant="outline" disabled={pending || page === 1} onClick={() => void load({ search, filter, page: page - 1 })}>Назад</Button>
          <span className="text-sm text-[#6F675F]">{page} из {totalPages}</span>
          <Button type="button" variant="outline" disabled={pending || page >= totalPages} onClick={() => void load({ search, filter, page: page + 1 })}>Вперёд</Button>
        </nav>
      ) : null}
    </div>
  );
}
