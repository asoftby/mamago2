"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { postInboxAction } from "./inboxApi";

type Contacts = { name: string | null; phone: string | null; address: string | null };

/** Loaded on demand, because every disclosure is logged. */
export function PartyClientContacts({ requestId }: { requestId: string }) {
  const [contacts, setContacts] = useState<Contacts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reveal() {
    setBusy(true);
    setError(null);
    try {
      setContacts(await postInboxAction(
        `/api/business/party-requests/${encodeURIComponent(requestId)}/contacts`, {},
      ) as Contacts);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось выполнить действие");
    } finally {
      setBusy(false);
    }
  }

  if (contacts) {
    return (
      <dl className="space-y-1 rounded-[22px] bg-[#FBF8F4] p-3 text-sm text-[#3A342E]" data-testid="party-contacts">
        <div><dt className="inline text-[#6F675F]">Клиент: </dt><dd className="inline">{contacts.name ?? "имя не указано"}</dd></div>
        <div><dt className="inline text-[#6F675F]">Телефон: </dt><dd className="inline">
          {contacts.phone ? <a className="font-medium underline" href={`tel:${contacts.phone.replace(/[^+\d]/g, "")}`}>{contacts.phone}</a> : "не указан"}
        </dd></div>
        {contacts.address ? <div><dt className="inline text-[#6F675F]">Адрес: </dt><dd className="inline break-words">{contacts.address}</dd></div> : null}
      </dl>
    );
  }
  return (
    <div className="space-y-1">
      <Button variant="outline" className="h-11 w-full sm:w-auto" disabled={busy} onClick={() => void reveal()}>
        Показать контакты клиента
      </Button>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
