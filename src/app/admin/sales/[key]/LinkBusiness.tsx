"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { parseClientKey } from "@/features/sales/model";
import type { ClientMatch, SalesClientList } from "@/server/services/sales/salesQueries";
import { FormError, TextField } from "../_components/fields";
import { SalesDialog } from "../_components/SalesDialog";
import { salesRequest, useSalesAction } from "../_components/useSalesAction";

/** The client has registered: history, contacts and the deal move to the business for good. */
export function LinkBusiness({ leadId, matches }: { leadId: string; matches: ClientMatch[] }) {
  const { pending, error, run } = useSalesAction();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<{ key: string; name: string } | null>(null);
  const match = matches[0];

  // After linking, the refreshed page redirects to the card of the business.
  const link = (key: string) => void run(
    () => salesRequest(`/work/leads/${leadId}/convert`, { businessId: parseClientKey(key)!.id }),
    { success: "Клиент связан с бизнесом", onDone: () => { setOpen(false); setChosen(null); } },
  );

  return (
    <section aria-label="Связь с бизнесом на сайте" className={match ? "rounded-2xl bg-amber-50 p-4 text-sm text-amber-800" : undefined}>
      {match ? <p className="mb-2">Похоже, уже зарегистрирован: <b className="font-semibold">{match.name}</b>, {match.reason}.</p> : null}
      <div className="flex flex-wrap gap-2">
        {match ? <Button type="button" variant="outline" onClick={() => setChosen(match)}>Связать</Button> : null}
        <Button type="button" variant={match ? "ghost" : "outline"} onClick={() => setOpen(true)}>{match ? "Выбрать другой бизнес" : "Связать с бизнесом на сайте"}</Button>
      </div>
      {chosen ? (
        <SalesDialog title="Связать с бизнесом?" submitLabel="Связать" pending={pending} error={error} onClose={() => setChosen(null)} onSubmit={() => link(chosen.key)}>
          <p className="text-sm text-[#141210]">История, контакты и сделка перейдут в карточку «{chosen.name}». Разъединить их потом нельзя.</p>
        </SalesDialog>
      ) : open ? <PickBusiness onPick={setChosen} onClose={() => setOpen(false)} /> : null}
      {chosen || open ? null : <FormError>{error}</FormError>}
    </section>
  );
}

function PickBusiness({ onPick, onClose }: { onPick: (business: { key: string; name: string }) => void; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<SalesClientList["clients"] | null>(null);
  const [failed, setFailed] = useState("");
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      salesRequest<SalesClientList>("/sales/clients/search", { search, filter: "registered", page: 1 }).then(
        (result) => { if (current) { setFound(result.clients); setFailed(""); } },
        () => { if (current) setFailed("Не удалось загрузить список. Измените запрос."); },
      );
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [search]);
  return (
    <SalesDialog title="Выберите бизнес" pending={false} error={failed} onClose={onClose}>
      <TextField type="search" label="Название, телефон или УНП" value={search} onChange={setSearch} maxLength={100} />
      {found === null ? failed ? null : <p className="text-sm text-[#6F675F]">Загружаем…</p>
        : found.length === 0 ? <p className="text-sm text-[#6F675F]">Ничего не найдено.</p> : (
          <ul className="divide-y divide-[#ECE6DD]">
            {found.map((client) => (
              <li key={client.key} className="flex items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1 break-words text-[#141210]">{client.name}<span className="block text-xs text-[#6F675F]">{client.contact}</span></span>
                <Button type="button" variant="outline" onClick={() => onPick(client)}>Выбрать</Button>
              </li>
            ))}
          </ul>
        )}
    </SalesDialog>
  );
}
