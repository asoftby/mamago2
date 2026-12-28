"use client";

import { useState } from "react";
import { CloseIcon } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { findStopWord } from "../model";
import { BAN_TERMS, REASONS, describeDecision, suggestedReason, type Decision } from "./decision";
import { BLOCK_WORDS, HOLD_WORDS, LOG, PLACE_NAME, QUEUE, type QueueItem, type QueueKind } from "./fixtures";

const TABS = [
  ["queue", "На проверке"],
  ["rules", "Правила и стоп-слова"],
  ["log", "Журнал"],
] as const;
type Tab = (typeof TABS)[number][0];

const FILTERS: Array<["all" | QueueKind, string]> = [
  ["all", "Все"],
  ["flag", "Жалобы"],
  ["word", "Стоп-слова"],
  ["link", "Ссылки и телефоны"],
  ["new", "Новички"],
];

const PILL = "min-h-11 cursor-pointer rounded-full px-4 text-sm font-medium";
const CARD = "rounded-lg border border-gray-200 bg-white p-5";

export function DiscussionsModeration() {
  const [tab, setTab] = useState<Tab>("queue");
  return (
    <div className="space-y-5 p-4 sm:p-8">
      <h1 className="text-2xl font-semibold">Обсуждения</h1>
      <nav aria-label="Разделы" className="flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={tab === key ? "page" : undefined}
            className={cn(PILL, tab === key ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600")}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {/* Вкладки не размонтируются: принятые решения и слова не пропадают. */}
      <div hidden={tab !== "queue"}><Queue /></div>
      <div hidden={tab !== "rules"}><Rules /></div>
      <div hidden={tab !== "log"}><Log /></div>
    </div>
  );
}

function Queue() {
  const [filter, setFilter] = useState<"all" | QueueKind>("all");
  const [gone, setGone] = useState<number[]>([]);
  const [done, setDone] = useState("");
  const [asked, setAsked] = useState<{ item: QueueItem; decision: Decision } | null>(null);

  const left = QUEUE.filter((m) => !gone.includes(m.id));
  const shown = left.filter((m) => filter === "all" || m.kind === filter);

  const finish = (id: number, text: string) => {
    setGone([...gone, id]);
    setDone(text);
    setAsked(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            className={cn(PILL, "border bg-white", filter === key ? "border-gray-900 font-semibold" : "border-gray-200 font-normal")}
            onClick={() => setFilter(key)}
          >
            {label} · {left.filter((m) => key === "all" || m.kind === key).length}
          </button>
        ))}
      </div>

      {done ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-900 px-4 py-1 text-sm text-white">
          <span>{done}</span>
          <button
            type="button"
            className="min-h-11 cursor-pointer underline underline-offset-4"
            onClick={() => {
              setGone(gone.slice(0, -1));
              setDone("");
            }}
          >
            Отменить
          </button>
        </div>
      ) : null}

      {shown.length === 0 ? <p className={cn(CARD, "p-10 text-center text-base text-gray-500")}>Здесь всё проверено</p> : null}

      {shown.map((item) => (
        <article key={item.id} className={cn(CARD, "flex flex-wrap gap-x-6 gap-y-5")}>
          <div className="flex min-w-0 flex-[3_1_380px] flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{item.why}</span>
              <span className="text-[13px] text-gray-500">{item.wasPublished ? "Был опубликован, сейчас скрыт" : "Ещё не опубликован"}</span>
            </div>
            <p className="text-base leading-normal">
              {item.before}
              {item.match ? <mark className="rounded bg-amber-200 text-gray-900">{item.match}</mark> : null}
              {item.after}
            </p>
            <p className="text-sm text-gray-500">
              {PLACE_NAME} · «{item.topic}» · {item.time}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="min-h-11 bg-green-700 text-white hover:bg-green-800" onClick={() => finish(item.id, item.wasPublished ? "Сообщение возвращено" : "Сообщение опубликовано")}>
                {item.wasPublished ? "Вернуть" : "Опубликовать"}
              </Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setAsked({ item, decision: item.wasPublished ? "hide" : "reject" })}>
                {item.wasPublished ? "Оставить скрытым" : "Отклонить"}
              </Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setAsked({ item, decision: "warn" })}>
                Предупредить
              </Button>
              <Button type="button" variant="outline" className="min-h-11 text-red-700 hover:text-red-700" onClick={() => setAsked({ item, decision: "ban" })}>
                Заблокировать
              </Button>
            </div>
          </div>
          <div className="flex flex-[1_1_220px] flex-col gap-1.5 rounded-lg bg-gray-50 px-4 py-3.5 text-sm leading-[1.45] text-gray-600">
            <span className="font-semibold text-gray-900">{item.author}</span>
            <span>{item.since}</span>
            <span>
              Опубликовано: {item.published}, отклонено: {item.rejected}
            </span>
            <span className={item.warnings ? "text-amber-800" : undefined}>Предупреждений: {item.warnings}</span>
          </div>
        </article>
      ))}

      <Dialog open={asked !== null} onOpenChange={(open) => !open && setAsked(null)}>
        <DialogContent showCloseButton={false} className="gap-4 rounded-xl sm:max-w-[480px]">
          {asked ? <DecisionForm key={`${asked.item.id}:${asked.decision}`} {...asked} onCancel={() => setAsked(null)} onConfirm={(text) => finish(asked.item.id, text)} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DecisionForm({
  item,
  decision,
  onCancel,
  onConfirm,
}: {
  item: QueueItem;
  decision: Decision;
  onCancel: () => void;
  onConfirm: (done: string) => void;
}) {
  const [reason, setReason] = useState(() => suggestedReason(item));
  const [term, setTerm] = useState(1);
  const [wipe, setWipe] = useState(true);
  const text = describeDecision(decision, item.author, reason, term);
  const row = "flex min-h-11 cursor-pointer items-center gap-3 text-base";

  return (
    <>
      <DialogTitle className="text-xl font-semibold">{text.title}</DialogTitle>
      {decision === "ban" ? (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">На какой срок</span>
          <div className="flex flex-wrap gap-2">
            {BAN_TERMS.map((label, i) => (
              <button key={label} type="button" aria-pressed={term === i} className={cn(PILL, "border", term === i ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white")} onClick={() => setTerm(i)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <fieldset>
        <legend className="pb-1 text-sm font-medium">Причина</legend>
        {REASONS.map((label, i) => (
          <label key={label} className={row}>
            <input type="radio" name="discussion-decision" className="h-5 w-5 accent-gray-900" checked={reason === i} onChange={() => setReason(i)} />
            {label}
          </label>
        ))}
      </fieldset>
      {decision === "ban" ? (
        <label className={row}>
          <input type="checkbox" className="h-5 w-5 accent-gray-900" checked={wipe} onChange={(e) => setWipe(e.target.checked)} />
          Скрыть все сообщения автора
        </label>
      ) : null}
      <p className="rounded-lg bg-gray-50 px-3.5 py-3 text-sm leading-normal text-gray-600">Автор увидит: «{text.preview}»</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
          Отмена
        </Button>
        <Button type="button" className={cn("min-h-11", decision === "ban" && "bg-red-700 text-white hover:bg-red-800")} onClick={() => onConfirm(text.done)}>
          {text.confirm}
        </Button>
      </div>
    </>
  );
}

function Rule({ label, hint, amount, amountLabel }: { label: string; hint?: string; amount?: number; amountLabel?: string }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <label className="flex min-h-11 flex-1 cursor-pointer items-start gap-3">
        <input type="checkbox" defaultChecked className="mt-0.5 h-5 w-5 accent-gray-900" />
        <span className="flex flex-col text-base">
          {label}
          {hint ? <span className="text-sm text-gray-500">{hint}</span> : null}
        </span>
      </label>
      {amount != null ? (
        <input type="number" min={1} defaultValue={amount} aria-label={amountLabel} className="h-11 w-20 rounded-lg border border-gray-200 px-3 text-base" />
      ) : null}
    </div>
  );
}

function WordList({ title, hint, words, onChange }: { title: string; hint: string; words: string[]; onChange: (words: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const word = draft.trim().toLowerCase();
    if (!word || words.includes(word)) return;
    onChange([...words, word]);
    setDraft("");
  };
  return (
    <div className="flex flex-[1_1_300px] flex-col gap-3">
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-gray-500">{hint}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {words.map((word) => (
          <span key={word} className="inline-flex items-center gap-1 rounded-full bg-gray-100 pl-3 text-sm">
            {word}
            <button type="button" aria-label={`Убрать слово ${word}`} className="inline-flex h-11 w-9 cursor-pointer items-center justify-center text-gray-500" onClick={() => onChange(words.filter((w) => w !== word))}>
              <CloseIcon className="h-4 w-4" />
            </button>
          </span>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Новое слово" aria-label={`Новое слово: ${title}`} className="h-11 min-w-0 flex-1 rounded-lg border border-gray-200 px-3 text-base" />
        <Button type="submit" variant="outline" className="min-h-11">
          Добавить
        </Button>
      </form>
    </div>
  );
}

function Rules() {
  const [hold, setHold] = useState(HOLD_WORDS);
  const [block, setBlock] = useState(BLOCK_WORDS);
  const [phrase, setPhrase] = useState("Осторожно, тут и д и о т ы на кассе");
  const blocked = findStopWord(phrase, block);
  const held = findStopWord(phrase, hold);
  return (
    <div className="space-y-5">
      <section className={CARD}>
        <h2 className="mb-2 text-lg font-semibold">Что проверяем до публикации</h2>
        <Rule label="Стоп-слова" hint="Находим и с пробелами между буквами, и с латиницей" />
        <Rule label="Ссылки, телефоны и ники" hint="Защита от рекламы" />
        <Rule label="Первые сообщения нового автора" hint="Дальше публикуются сразу, если нет других причин" amount={3} amountLabel="Сколько первых сообщений проверять" />
        <h2 className="mt-4 mb-2 text-lg font-semibold">Когда скрываем опубликованное</h2>
        <Rule label="После нескольких жалоб" hint="Жалоба самого места попадает в очередь, но сама ответ не скрывает" amount={3} amountLabel="Сколько жалоб нужно" />
        <Rule label="Данные или фото ребёнка" hint="Скрываем после первой жалобы" />
      </section>
      <section className={cn(CARD, "space-y-5")}>
        <h2 className="text-lg font-semibold">Стоп-слова</h2>
        <div className="flex flex-wrap gap-6">
          <WordList title="Отправлять на проверку" hint="Решает модератор" words={hold} onChange={setHold} />
          <WordList title="Не принимать совсем" hint="Автор сразу видит, что текст нужно изменить" words={block} onChange={setBlock} />
        </div>
        <div className="flex flex-col gap-2 border-t border-gray-200 pt-4">
          <label htmlFor="discussion-try" className="text-sm font-medium">
            Проверить фразу
          </label>
          <input id="discussion-try" value={phrase} onChange={(e) => setPhrase(e.target.value)} className="h-11 rounded-lg border border-gray-200 px-3 text-base" />
          <p role="status" className={cn("text-sm font-medium", blocked ? "text-red-700" : held ? "text-amber-800" : "text-green-700")}>
            {blocked ? `Не примем: «${blocked}»` : held ? `Уйдёт на проверку: «${held}»` : "Стоп-слов нет"}
          </p>
        </div>
      </section>
    </div>
  );
}

function Log() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">Все решения сохраняются. Удалить запись нельзя.</p>
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-gray-200 text-gray-500">
            <tr>
              {["Когда", "Кто решил", "Действие", "Автор", "Причина"].map((head) => (
                <th key={head} scope="col" className="px-4 py-3 font-medium">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {LOG.map((row) => (
              <tr key={row.when} className="border-b border-gray-100 last:border-0">
                <th scope="row" className="px-4 py-3 font-normal">{row.when}</th>
                <td className="px-4 py-3">{row.who}</td>
                <td className="px-4 py-3">{row.action}</td>
                <td className="px-4 py-3">{row.author}</td>
                <td className="px-4 py-3">{row.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
