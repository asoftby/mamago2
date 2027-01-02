"use client";

import Link from "next/link";
import { useState } from "react";
import { FileText, MessageCircle, Phone, Users } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/Chip";
import {
  CONTACT_TYPES, CONTACT_TYPE_LABELS, LOST_REASONS, LOST_REASON_LABELS, SALES_STAGES, SALES_STAGE_LABELS,
  isLate, salesDay, salesTime, type ContactType, type SalesStage,
} from "@/features/sales/model";
import type { SalesOffer } from "@/server/services/sales/salesOffer";
import type { SalesClient } from "@/server/services/sales/salesQueries";
import { ChipChoice, FormError, TextField } from "../_components/fields";
import { LogContactDialog } from "../_components/LogContactDialog";
import { NextStepDialog } from "../_components/NextStepDialog";
import { SalesDialog } from "../_components/SalesDialog";
import { OfferTag, Tag, stageChipClass } from "../_components/StageTag";
import { salesRequest, useSalesAction } from "../_components/useSalesAction";
import { LinkBusiness } from "./LinkBusiness";
import { OfferPanel } from "./OfferPanel";
import { Timeline } from "./Timeline";

const panel = "rounded-2xl border border-[#ECE6DD] bg-white p-4";
const ICONS = { CALL: Phone, MESSAGE: MessageCircle, MEETING: Users, NOTE: FileText } as const;
type Window = { kind: "log"; type: ContactType } | { kind: "next" | "lost" | "amount" | "person" } | null;

export function ClientCard({ client, offer }: { client: SalesClient; offer: SalesOffer | null }) {
  const [open, setOpen] = useState<Window>(null);
  const { pending, error, run } = useSalesAction();
  const close = () => setOpen(null);
  const change = (body: object, success: string) =>
    void run(() => salesRequest(`/sales/clients/${client.key}`, body, "PATCH"), { success });
  // A catalogue place can be marked «Не предлагать» before there is any deal.
  const muted = client.doNotContact || offer?.status === "mute";
  const people = [...new Set(client.people.map((person) => person.name))];

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="t-page min-w-0 break-words text-[#141210]">{client.name}</h1>
          {client.proUntil ? <Tag className="bg-green-50 text-green-700">PRO до {salesDay(client.proUntil)}</Tag>
            : offer ? <OfferTag status={offer.status} /> : <Tag>{client.registered ? "Зарегистрирован" : "Не зарегистрирован"}</Tag>}
        </div>
        {client.source ? <p className="mt-1 text-sm text-[#6F675F]">{client.source}</p> : null}
        {client.doNotContact && !offer ? <p className="mt-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">Клиент просил не беспокоить рассылками.</p> : null}
      </header>

      {client.leadId ? <LinkBusiness leadId={client.leadId} matches={client.matches} /> : null}

      {offer ? (
        <OfferPanel clientKey={client.key} offer={offer} lostReason={client.lostReason}
          onAddContact={() => setOpen({ kind: "person" })} onRefuse={() => setOpen({ kind: "lost" })} />
      ) : null}

      <section aria-label="Записать контакт" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {CONTACT_TYPES.map((type) => {
          const Icon = ICONS[type];
          return (
            <Button key={type} type="button" size="lg" variant={type === "CALL" ? "default" : "outline"} className="rounded-full"
              onClick={() => setOpen({ kind: "log", type })}><Icon aria-hidden />{CONTACT_TYPE_LABELS[type]}</Button>
          );
        })}
      </section>

      <section aria-labelledby="sales-stage" aria-busy={pending}>
        <h2 id="sales-stage" className="mb-2 text-sm text-[#6F675F]">Этап сделки</h2>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          {SALES_STAGES.map((stage: SalesStage) => (
            <Chip key={stage} type="button" className={`shrink-0 ${stageChipClass(stage, client.stage === stage)}`} disabled={pending} active={client.stage === stage} aria-pressed={client.stage === stage}
              onClick={() => {
                if (stage === client.stage) return;
                if (stage === "LOST") setOpen({ kind: "lost" });
                else change({ action: "stage", stage }, `Этап: ${SALES_STAGE_LABELS[stage]}`);
              }}>{SALES_STAGE_LABELS[stage]}</Chip>
          ))}
        </div>
        {open ? null : <FormError>{error}</FormError>}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <section className={`${panel} flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0 flex-[1_1_200px]">
              <h2 className="text-sm text-[#6F675F]">Следующий шаг</h2>
              <p className={`t-card break-words ${client.next && isLate(client.next.at) ? "text-red-700" : "text-[#141210]"}`}>{client.next?.text ?? "Не назначен"}</p>
              {client.next ? <p className="text-sm text-[#6F675F]">{salesDay(client.next.at)}, {salesTime(client.next.at)}</p> : null}
            </div>
            <Button type="button" size="lg" variant="outline" className="rounded-full" onClick={() => setOpen({ kind: "next" })}>{client.next ? "Изменить" : "Назначить"}</Button>
          </section>
          <Timeline entries={client.timeline} />
        </div>

        <div className="min-w-0 space-y-4">
          <section className={panel} aria-labelledby="sales-people">
            <div className="flex items-center justify-between gap-2">
              <h2 id="sales-people" className="t-section text-[#141210]">Контакты</h2>
              <Button type="button" variant="ghost" onClick={() => setOpen({ kind: "person" })}>Добавить</Button>
            </div>
            {client.people.length === 0 ? <p className="text-sm text-[#6F675F]">Контактов нет.</p> : (
              <ul className="divide-y divide-[#ECE6DD]">
                {client.people.map((person) => (
                  <li key={person.id} className="py-3 text-sm">
                    <p className="break-words font-medium text-[#141210]">{person.name}</p>
                    <p className="text-xs text-[#6F675F]">{person.role}</p>
                    {person.phone ? <a href={`tel:${person.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-8 items-center text-[#141210] underline">{person.phone}</a> : null}
                    {person.email ? <p><a href={`mailto:${person.email}`} className="inline-flex min-h-8 items-center break-all text-[#141210] underline">{person.email}</a></p> : null}
                    {person.handle ? <p className="break-all text-[#141210]">{person.handle}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className={panel} aria-labelledby="sales-about">
            <h2 id="sales-about" className="t-section text-[#141210]">О клиенте</h2>
            <dl className="divide-y divide-[#ECE6DD] text-sm">
              <Fact label="Сумма сделки" value={client.amount ? `${client.amount} BYN` : "Не указана"} action="Изменить" onAction={() => setOpen({ kind: "amount" })} />
              <Fact label="УНП" value={client.unp ?? "Не указан"} />
              <Fact label="На сайте" value={client.onSite} href={offer?.page} />
              {offer?.article ? <Fact label="Статья" value={offer.article.title} href={offer.article.url} /> : null}
              {offer && offer.events > 0 ? <Fact label="События в афише" value={String(offer.events)} /> : null}
              {offer && offer.similar > 0 ? <Fact label="Похожие места с владельцем" value={String(offer.similar)} /> : null}
              {client.lostReason ? <Fact label="Причина отказа" value={client.lostReason} /> : null}
              <Fact label="Рассылки" value={muted ? "Не беспокоить" : "Можно писать"} action="Изменить" disabled={pending}
                onAction={() => change({ action: "doNotContact", value: !muted }, muted ? "Писать можно" : "Отмечено: не беспокоить")} />
            </dl>
            {client.businessHref ? <Link href={client.businessHref} className="mt-3 inline-flex min-h-8 items-center text-sm text-[#141210] underline">Профиль бизнеса и тариф</Link> : null}
          </section>
        </div>
      </div>

      {open?.kind === "log" ? <LogContactDialog clientKey={client.key} clientName={client.name} people={people} initialType={open.type} onClose={close} /> : null}
      {open?.kind === "next" ? <NextStepDialog clientKey={client.key} clientName={client.name} next={client.next} onClose={close} /> : null}
      {open?.kind === "lost" ? <LostDialog clientKey={client.key} onClose={close} /> : null}
      {open?.kind === "amount" ? <AmountDialog clientKey={client.key} amount={client.amount} onClose={close} /> : null}
      {open?.kind === "person" ? <PersonDialog clientKey={client.key} onClose={close} /> : null}
    </div>
  );
}

function Fact({ label, value, href, action, onAction, disabled }: { label: string; value: string; href?: string | null; action?: string; onAction?: () => void; disabled?: boolean }) {
  return (
    <div className="py-3">
      <dt className="text-xs text-[#6F675F]">{label}</dt>
      <dd className="flex items-center justify-between gap-3 text-[#141210]">
        {href ? <a href={href} target="_blank" rel="noopener noreferrer" className="min-w-0 break-words underline">{value}</a> : <span className="min-w-0 break-words">{value}</span>}
        {action ? <button type="button" disabled={disabled} onClick={onAction} aria-label={`${label}: ${action.toLowerCase()}`} className="min-h-8 shrink-0 underline disabled:opacity-50">{action}</button> : null}
      </dd>
    </div>
  );
}

function LostDialog({ clientKey, onClose }: { clientKey: string; onClose: () => void }) {
  const { pending, error, setError, run } = useSalesAction();
  const [reason, setReason] = useState<(typeof LOST_REASONS)[number] | null>(null);
  return (
    <SalesDialog title="Почему отказ?" pending={pending} error={error} onClose={onClose} onSubmit={() => {
      if (!reason) return setError("Выберите причину отказа");
      void run(() => salesRequest(`/sales/clients/${clientKey}`, { action: "stage", stage: "LOST", lostReason: reason }, "PATCH"), { success: "Отказ записан", onDone: onClose });
    }}>
      <ChipChoice label="Причина" options={LOST_REASONS} labels={LOST_REASON_LABELS} value={reason} onChange={setReason} />
    </SalesDialog>
  );
}

function AmountDialog({ clientKey, amount, onClose }: { clientKey: string; amount: string; onClose: () => void }) {
  const { pending, error, run } = useSalesAction();
  const [value, setValue] = useState(amount);
  return (
    <SalesDialog title="Сумма сделки" pending={pending} error={error} onClose={onClose} onSubmit={() =>
      void run(() => salesRequest(`/sales/clients/${clientKey}`, { action: "amount", amount: value }, "PATCH"), { success: "Сумма сохранена", onDone: onClose })}>
      <TextField label="Сумма, BYN" value={value} onChange={setValue} inputMode="decimal" maxLength={13} />
    </SalesDialog>
  );
}

function PersonDialog({ clientKey, onClose }: { clientKey: string; onClose: () => void }) {
  const { pending, error, setError, run } = useSalesAction();
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [contact, setContact] = useState("");
  return (
    <SalesDialog title="Новый контакт" pending={pending} error={error} onClose={onClose} onSubmit={() => {
      if (!name.trim()) return setError("Укажите имя");
      if (!contact.trim()) return setError("Укажите телефон, почту или аккаунт");
      void run(() => salesRequest(`/sales/clients/${clientKey}/contacts`, { name, role, contact }), { success: "Контакт добавлен", onDone: onClose });
    }}>
      <TextField label="Имя" value={name} onChange={setName} maxLength={200} />
      <TextField label="Роль" value={role} onChange={setRole} maxLength={100} placeholder="Владелец, бухгалтер, администратор" />
      <TextField label="Телефон, почта или аккаунт" value={contact} onChange={setContact} maxLength={200} />
    </SalesDialog>
  );
}
