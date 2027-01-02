"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Plus } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/Chip";
import { LEAD_SOURCES, salesPath } from "@/features/sales/model";
import type { ClientMatch } from "@/server/services/sales/salesQueries";
import { ChipChoice, TextField } from "./fields";
import { SalesDialog } from "./SalesDialog";
import { salesRequest, useSalesAction } from "./useSalesAction";

type Mode = "manual" | "catalog";
const SOURCE_LABELS = Object.fromEntries(LEAD_SOURCES.map((source) => [source, source])) as Record<(typeof LEAD_SOURCES)[number], string>;

export function AddClientButton() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("manual");
  const close = () => setOpen(false);
  const tabs = (
    <div className="flex flex-wrap gap-2">
      <Chip type="button" active={mode === "manual"} aria-pressed={mode === "manual"} onClick={() => setMode("manual")}>Вручную</Chip>
      <Chip type="button" active={mode === "catalog"} aria-pressed={mode === "catalog"} onClick={() => setMode("catalog")}>Из каталога</Chip>
    </div>
  );
  return (
    <>
      <Button type="button" size="lg" className="rounded-full" onClick={() => { setMode("manual"); setOpen(true); }}><Plus aria-hidden />Клиент</Button>
      {open ? mode === "manual" ? <ManualClient tabs={tabs} onClose={close} /> : <CatalogClient tabs={tabs} onClose={close} /> : null}
    </>
  );
}

function ManualClient({ tabs, onClose }: { tabs: React.ReactNode; onClose: () => void }) {
  const router = useRouter();
  const { pending, error, setError, run } = useSalesAction();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contact, setContact] = useState("");
  const [unp, setUnp] = useState("");
  const [source, setSource] = useState<(typeof LEAD_SOURCES)[number] | null>(null);
  const [matches, setMatches] = useState<ClientMatch[]>([]);

  // A hint, not a check: if it fails, the server still refuses a repeated UNP.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const empty = name.trim().length < 4 && contact.trim().length < 5 && unp.trim().length < 9;
      const found = empty ? [] : await salesRequest<{ matches: ClientMatch[] }>("/sales/clients/duplicates", { name, contact, unp })
        .then((result) => result.matches, () => []);
      if (current) setMatches(found);
    }, 500);
    return () => { current = false; clearTimeout(timer); };
  }, [name, contact, unp]);

  function submit() {
    if (name.trim().length < 2) return setError("Укажите название");
    if (!contact.trim()) return setError("Укажите телефон, почту или аккаунт");
    void run(() => salesRequest<{ key: string }>("/sales/clients", { name, contactName, contact, unp, source, requestKey }), {
      success: "Клиент добавлен", onDone: ({ key }) => { onClose(); router.push(salesPath(`/${key}`)); },
    });
  }

  return (
    <SalesDialog title="Новый клиент" submitLabel="Добавить" pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      {tabs}
      <TextField label="Название" value={name} onChange={setName} maxLength={200} />
      <TextField label="Телефон, почта или аккаунт" value={contact} onChange={setContact} maxLength={200} />
      {matches.length > 0 ? (
        <div role="status" className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">
          <p className="font-semibold">Похоже, уже есть</p>
          <ul>
            {matches.map((match) => (
              <li key={match.key}>
                <Link href={salesPath(`/${match.key}`)} onClick={onClose} className="inline-flex min-h-8 items-center underline">{match.name}</Link>, {match.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <TextField label="Контактное лицо" value={contactName} onChange={setContactName} maxLength={200} />
      <TextField label="УНП, если известен" value={unp} onChange={setUnp} inputMode="numeric" maxLength={9} />
      <ChipChoice label="Откуда" options={LEAD_SOURCES} labels={SOURCE_LABELS} value={source} onChange={setSource} />
    </SalesDialog>
  );
}

type CatalogPlace = { id: string; title: string; hint: string };

function CatalogClient({ tabs, onClose }: { tabs: React.ReactNode; onClose: () => void }) {
  const router = useRouter();
  const { pending, error, run } = useSalesAction();
  const [search, setSearch] = useState("");
  const [places, setPlaces] = useState<CatalogPlace[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      salesRequest<{ places: CatalogPlace[] }>("/sales/catalog/search", { search }).then(
        (result) => { if (current) { setPlaces(result.places); setFailed(false); } },
        () => { if (current) setFailed(true); },
      );
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [search]);

  return (
    <SalesDialog title="Новый клиент" pending={pending} error={error} onClose={onClose}>
      {tabs}
      <TextField type="search" label="Место в каталоге без владельца" value={search} onChange={setSearch} maxLength={100} placeholder="Название" />
      {failed ? <p role="alert" className="text-sm text-red-600">Не удалось загрузить места. Измените запрос или откройте окно ещё раз.</p>
        : places === null ? <p className="text-sm text-[#6F675F]">Загружаем…</p>
        : places.length === 0 ? <p className="text-sm text-[#6F675F]">Свободных мест с таким названием нет.</p> : (
          <ul className="divide-y divide-[#ECE6DD]">
            {places.map((place) => (
              <li key={place.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-[#141210]">{place.title}</p>
                  {place.hint ? <p className="text-xs text-[#6F675F]">{place.hint}</p> : null}
                </div>
                <Button type="button" variant="outline" disabled={pending}
                  onClick={() => void run(() => salesRequest<{ key: string }>("/sales/catalog", { placeId: place.id }), {
                    success: "Добавлен в продажи", onDone: ({ key }) => { onClose(); router.push(salesPath(`/${key}`)); },
                  })}>
                  В работу
                </Button>
              </li>
            ))}
          </ul>
        )}
    </SalesDialog>
  );
}
