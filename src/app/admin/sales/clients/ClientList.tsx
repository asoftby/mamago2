"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Search } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/input";
import { MENTION_ORIGIN_LABELS, type MentionOrigin } from "@/features/sales/articleMentions";
import { CLIENT_LIST_FILTERS, CLIENT_LIST_FILTER_LABELS, type ClientListFilter } from "@/features/sales/model";
import { adminPath } from "@/lib/routing/surface";
import type { SalesClientList } from "@/server/services/sales/salesQueries";
import { OfferRow } from "../_components/OfferRow";
import { salesRequest } from "../_components/useSalesAction";

export function ClientList({ initial }: { initial: SalesClientList }) {
  const [result, setResult] = useState(initial);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const { clients, mentions, counts, totalPages, filter, page, search } = result;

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
            onClick={() => void load({ search, filter: item, page: 1 })}>{CLIENT_LIST_FILTER_LABELS[item]} {counts[item]}</Chip>
        ))}
      </div>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      {filter === "unset" ? <ScanArticles onDone={() => void load({ search, filter, page: 1 })} /> : null}
      {clients.length + mentions.length === 0 ? (
        <p className="rounded-2xl bg-[#F6F1E9] p-4 text-sm text-[#141210]">{filter === "unset" ? "Для всех, о ком писали, ответ выбран." : "Никого не нашли."}</p>
      ) : (
        <ul className="divide-y divide-[#ECE6DD] rounded-2xl border border-[#ECE6DD] bg-white">
          {clients.map((client) => <OfferRow key={client.key} client={client} showStatus={filter !== client.status} />)}
          {mentions.map((mention) => (
            <li key={mention.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
              <span className="min-w-0 flex-[1_1_240px]">
                <span className="block break-words text-sm font-semibold text-[#141210]">{mention.name}</span>
                <span className="block break-words text-sm text-[#141210]">«{mention.article.title}»</span>
                <span className="block text-xs text-[#6F675F]">{[MENTION_ORIGIN_LABELS[mention.origin as MentionOrigin], mention.phoneE164].filter(Boolean).join(" · ")}</span>
              </span>
              <Button asChild variant="outline" className="rounded-full">
                <Link href={adminPath(`/content/articles/${mention.article.id}/edit#mentions`)} aria-label={`Выбрать: ${mention.name}`}>Выбрать</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {filter === "need" && clients.length > 0 ? (
        <p className="text-sm text-[#6F675F]">Сверху те, о ком вышла свежая статья. В воронку клиент попадёт после первого письма.</p>
      ) : null}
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

/** Articles written before this section: looked through in small portions, can be stopped and continued. */
function ScanArticles({ onDone }: { onDone: () => void }) {
  const [state, setState] = useState<{ running: boolean; checked: number; left: number | null; error: string }>({ running: false, checked: 0, left: null, error: "" });
  async function scan() {
    if (state.running) return;
    let checked = 0;
    setState({ running: true, checked, left: null, error: "" });
    try {
      for (;;) {
        const portion = await salesRequest<{ checked: number; left: number }>("/sales/articles/scan", {});
        checked += portion.checked;
        const more = portion.left > 0 && portion.checked > 0;
        setState({ running: more, checked, left: portion.left, error: "" });
        if (!more) break;
      }
      onDone();
    } catch (reason) {
      setState({ running: false, checked, left: null, error: reason instanceof Error ? reason.message : "Не получилось. Повторите." });
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" className="rounded-full" disabled={state.running} onClick={() => void scan()}>
        {state.running ? "Разбираем…" : "Разобрать старые статьи"}
      </Button>
      <p role="status" className="text-sm text-[#6F675F]">
        {state.error ? null : state.running ? `Готово: ${state.checked}${state.left ? `, осталось: ${state.left}` : ""}`
          : state.left === 0 ? state.checked ? `Разобрали статей: ${state.checked}` : "Все статьи уже разобраны" : "Найдём, о ком писали раньше. Новые статьи разбираются сами."}
      </p>
      {state.error ? <p role="alert" className="text-sm text-red-600">{state.error}</p> : null}
    </div>
  );
}
