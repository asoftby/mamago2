"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormError, TextField } from "@/app/admin/sales/_components/fields";
import { SalesDialog } from "@/app/admin/sales/_components/SalesDialog";
import { Tag } from "@/app/admin/sales/_components/StageTag";
import { salesRequest } from "@/app/admin/sales/_components/useSalesAction";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UnpLookupField } from "@/components/business/UnpLookupField";
import { MENTION_ORIGIN_LABELS } from "@/features/sales/articleMentions";
import { salesPath } from "@/features/sales/model";
import type { ArticleMentionRow } from "@/server/services/sales/articleMentions";

type Dialog = { kind: "list"; mention: ArticleMentionRow | null } | { kind: "find"; mention: ArticleMentionRow } | null;
type Answer = { mentions: ArticleMentionRow[] };

const DECIDED: Record<NonNullable<ArticleMentionRow["decision"]>, string> = {
  PLACE: "Это место из каталога", LISTED: "Добавлен без страницы", CLIENT: "Это наш клиент", SKIP: "Не предлагаем",
};

/** «О ком материал»: every business in the text gets a choice. Nothing here stops the article from being published. */
export function ArticleMentionsPanel({ articleId, revision }: { articleId: string | null; revision: number | null }) {
  const [mentions, setMentions] = useState<ArticleMentionRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (!articleId) return;
    try {
      const response = await fetch(`/api/admin/articles/${articleId}/mentions`, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error();
      setMentions((await response.json() as Answer).mentions);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [articleId]);
  // The text is searched on the server after every save.
  useEffect(() => { queueMicrotask(() => void load()); }, [load, revision]);

  async function send(path: string, body: object, method: "POST" | "PATCH", id: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(id);
    setError("");
    try {
      setMentions((await salesRequest<Answer>(`/articles/${articleId}/mentions${path}`, body, method)).mentions);
      setDialog(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не получилось сохранить. Повторите.");
    } finally {
      inFlight.current = false;
      setBusy("");
    }
  }
  const decide = (mention: ArticleMentionRow, body: object) => void send(`/${mention.id}`, body, "PATCH", mention.id);
  const left = mentions?.filter((mention) => mention.decision === null).length ?? 0;

  return (
    <Card id="mentions" className="scroll-mt-20 border-gray-200 shadow-sm">
      <CardHeader className="px-4 sm:px-6">
        <CardTitle className="t-card">О ком материал</CardTitle>
        <CardDescription>
          {articleId ? "Нашли в сохранённом тексте сами. Укажите, кто это: после публикации появится повод написать. Публиковать можно и сейчас, а выбрать позже."
            : "Сохраните статью, и мы найдём в тексте места, телефоны и ссылки."}
        </CardDescription>
      </CardHeader>
      {articleId ? (
        <CardContent className="space-y-4 px-4 sm:px-6">
          {failed ? (
            <p role="alert" className="text-sm text-red-600">Не удалось загрузить список. <button type="button" className="min-h-8 underline" onClick={() => void load()}>Повторить</button></p>
          ) : mentions === null ? <p className="text-sm text-muted-foreground">Загружаем…</p>
            : mentions.length === 0 ? <p className="text-sm text-muted-foreground">В тексте никого не нашли. Если статья о конкретном месте или бизнесе, добавьте его вручную.</p> : (
              <>
                <p role="status" className="text-sm text-muted-foreground">{left ? `Не выбрано: ${left}` : "Всё выбрано"}</p>
                <ul className="divide-y divide-gray-200">
                  {mentions.map((mention) => (
                    <Mention key={mention.id} mention={mention} busy={busy !== ""} onDecide={(body) => decide(mention, body)}
                      onList={() => { setError(""); setDialog({ kind: "list", mention }); }} onFind={() => { setError(""); setDialog({ kind: "find", mention }); }} />
                  ))}
                </ul>
              </>
            )}
          {dialog ? null : <FormError>{error}</FormError>}
          <Button type="button" variant="outline" className="rounded-full" onClick={() => { setError(""); setDialog({ kind: "list", mention: null }); }}>Добавить вручную</Button>
        </CardContent>
      ) : null}
      {dialog?.kind === "list" ? (
        <ListDialog mention={dialog.mention} pending={busy !== ""} error={error} onError={setError} onClose={() => setDialog(null)}
          onSubmit={(body, requestKey) => dialog.mention ? decide(dialog.mention, { action: "list", ...body }) : void send("", { ...body, requestKey }, "POST", "new")} />
      ) : null}
      {dialog?.kind === "find" ? (
        <FindDialog name={dialog.mention.name} pending={busy !== ""} error={error} onClose={() => setDialog(null)} onPick={(placeId) => decide(dialog.mention, { action: "place", placeId })} />
      ) : null}
    </Card>
  );
}

function Mention({ mention, busy, onDecide, onList, onFind }: {
  mention: ArticleMentionRow; busy: boolean; onDecide: (body: object) => void; onList: () => void; onFind: () => void;
}) {
  const { decision, place, client } = mention;
  const round = { type: "button", className: "rounded-full", disabled: busy } as const;
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-[1_1_200px]">
          <p className="break-words text-sm font-semibold text-foreground">{mention.name}</p>
          <p className="break-words text-xs text-muted-foreground">{[MENTION_ORIGIN_LABELS[mention.origin], mention.contact, mention.unp && `УНП ${mention.unp}`].filter(Boolean).join(" · ")}</p>
          {place && (decision === null || decision === "PLACE") ? (
            <p className="break-words text-xs text-muted-foreground">{decision ? "Место" : client ? "Похоже, это наш клиент" : "Похоже, это"}: {place.title}{place.city ? `, ${place.city}` : ""}</p>
          ) : decision === null && client ? <p className="text-xs text-muted-foreground">Похоже, это наш клиент: контакт совпадает</p> : null}
        </div>
        {decision ? <Tag className={decision === "SKIP" ? undefined : "bg-green-50 text-green-700"}>{decision === "PLACE" && place?.draft ? "Место создано, черновик" : DECIDED[decision]}</Tag>
          : <Tag className="bg-amber-50 text-amber-800">Не выбрано</Tag>}
      </div>
      <div className="flex flex-wrap gap-2">
        {decision ? (
          <>
            {place?.draft && decision === "PLACE" ? <Button asChild variant="outline" className="rounded-full"><Link href={`/editor/place/${place.id}/edit`}>Заполнить страницу</Link></Button> : null}
            {mention.salesKey ? <Button asChild variant="outline" className="rounded-full"><Link href={salesPath(`/${mention.salesKey}`)}>Открыть в продажах</Link></Button> : null}
            <Button {...round} variant="ghost" onClick={() => onDecide({ action: "reset" })}>{mention.origin === "MANUAL" ? "Убрать" : "Изменить"}</Button>
          </>
        ) : (
          <>
            {client ? <Button {...round} onClick={() => onDecide({ action: "client" })}>Это наш клиент</Button>
              : place ? <Button {...round} onClick={() => onDecide({ action: "place", placeId: place.id })}>Это место из каталога</Button>
              : <Button {...round} onClick={() => onDecide({ action: "create" })}>Создать место</Button>}
            {client ? null : <Button {...round} variant="outline" onClick={onList}>Добавить без страницы</Button>}
            <Button {...round} variant="outline" onClick={() => onDecide({ action: "skip" })}>Не предлагать</Button>
            <Button {...round} variant="ghost" onClick={onFind}>{place ? "Это другое место" : "Найти в каталоге"}</Button>
          </>
        )}
      </div>
    </li>
  );
}

function ListDialog({ mention, pending, error, onError, onSubmit, onClose }: {
  mention: ArticleMentionRow | null; pending: boolean; error: string; onError: (error: string) => void;
  onSubmit: (body: { name: string; unp: string; contact: string }, requestKey: string) => void; onClose: () => void;
}) {
  const [requestKey] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(mention?.name ?? "");
  const [unp, setUnp] = useState(mention?.unp ?? "");
  const [contact, setContact] = useState(mention?.contact ?? "");
  const [found, setFound] = useState<string | null>(null);
  return (
    <SalesDialog title={mention ? "Добавить без страницы" : "Добавить вручную"} subtitle="Бизнес попадёт в «Продажи», страницу на сайте не создаём."
      submitLabel="Добавить" pending={pending} error={error} onClose={onClose}
      onSubmit={() => {
        if (name.trim().length < 2) return onError("Укажите название");
        if (unp && !/^\d{9}$/.test(unp)) return onError("УНП состоит из 9 цифр");
        onSubmit({ name, unp, contact }, requestKey);
      }}>
      <TextField label="Название" value={name} onChange={setName} maxLength={200} />
      <div className="space-y-2">
        <UnpLookupField id="mention-unp" label="УНП, если известен" value={unp} onValueChange={(value) => { setUnp(value); setFound(null); }}
          onResolved={({ legalName }) => setFound(legalName)} />
        {found ? <p role="status" className="text-sm text-green-700">Нашли в реестре: {found}</p> : null}
      </div>
      <TextField label="Телефон, почта или Instagram" value={contact} onChange={setContact} maxLength={200} />
    </SalesDialog>
  );
}

type FoundPlace = { id: string; title: string; shortAddress: string | null; formattedAddr: string | null; status: string };

function FindDialog({ name, pending, error, onPick, onClose }: { name: string; pending: boolean; error: string; onPick: (placeId: string) => void; onClose: () => void }) {
  const [search, setSearch] = useState(name);
  const [places, setPlaces] = useState<FoundPlace[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      fetch(`/api/admin/places/search?q=${encodeURIComponent(search.trim())}`, { credentials: "same-origin" })
        .then((response) => response.ok ? response.json() as Promise<{ places: FoundPlace[] }> : Promise.reject(new Error()))
        .then((result) => { if (current) { setPlaces(result.places); setFailed(false); } }, () => { if (current) setFailed(true); });
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [search]);
  return (
    <SalesDialog title="Найти в каталоге" pending={pending} error={error} onClose={onClose}>
      <TextField type="search" label="Название или адрес" value={search} onChange={setSearch} maxLength={100} />
      {failed ? <p role="alert" className="text-sm text-red-600">Не удалось загрузить места. Измените запрос.</p>
        : places === null ? <p className="text-sm text-muted-foreground">Загружаем…</p>
        : places.length === 0 ? <p className="text-sm text-muted-foreground">Такого места нет. Закройте окно и нажмите «Создать место».</p> : (
          <ul className="divide-y divide-gray-200">
            {places.map((place) => (
              <li key={place.id} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1 break-words text-sm">{place.title}
                  <span className="block text-xs text-muted-foreground">{[place.shortAddress ?? place.formattedAddr, place.status === "PUBLISHED" ? null : "не опубликовано"].filter(Boolean).join(" · ")}</span>
                </span>
                <Button type="button" variant="outline" disabled={pending} onClick={() => onPick(place.id)}>Выбрать</Button>
              </li>
            ))}
          </ul>
        )}
    </SalesDialog>
  );
}
