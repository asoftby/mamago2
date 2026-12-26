"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ChevronRightIcon, CopyIcon, PlusIcon } from "@/components/icons/solar";
import { SETTINGS_DANGER, SETTINGS_ERROR, SETTINGS_HINT, SETTINGS_INPUT, SETTINGS_PRIMARY, SETTINGS_SECONDARY } from "@/components/settings/settingsUi";
import {
  adultDisplayName,
  familyActions,
  familyErrorMessage,
  roleLabel,
  type MemberRole,
} from "@/features/family/lib/familyMembersView";

export type FamilyMembersCardProps = {
  myRole: MemberRole;
  adults: Array<{ userId: string; displayName: string | null; role: MemberRole; isMe: boolean }>;
  invites: Array<{ id: string; createdAt: string }>;
  invitesEnabled: boolean;
  hasChildren: boolean;
};

async function call(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: {} };
  }
}

const ROW = "flex min-h-[68px] w-full items-center gap-4 text-left";
const CIRCLE = "flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[19px] font-semibold";

/** Что открыто в нижней шторке: приглашение, передача роли или выход. */
type Sheet = { kind: "invite" } | { kind: "transfer"; userId: string; name: string } | { kind: "leave" };

export function FamilyMembersCard(props: FamilyMembersCardProps) {
  const router = useRouter();
  const { myRole, adults, invites, invitesEnabled, hasChildren } = props;
  const actions = familyActions({ myRole, adultsCount: adults.length, invitesEnabled });

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyChildren, setCopyChildren] = useState(true);
  const [sheet, setSheet] = useState<Sheet | null>(null);

  const open = (next: Sheet | null) => {
    setError(null);
    setNotice(null);
    setLink(null);
    setSheet(next);
  };

  async function run(fn: () => Promise<{ ok: boolean; data: Record<string, unknown> }>, onOk: (data: Record<string, unknown>) => void) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) {
      setError(familyErrorMessage(res.data.error as string | undefined));
      return;
    }
    onOk(res.data);
  }

  const createInvite = () =>
    run(
      () => call("/api/family/invites", "POST", email.trim() ? { email: email.trim() } : {}),
      (data) => {
        const invite = data.invite as { url: string; emailSent: boolean };
        setLink(invite.url);
        setCopied(false);
        setNotice(invite.emailSent ? "Письмо отправлено. Ссылку можно скопировать и отправить самим." : null);
        setEmail("");
        router.refresh();
      },
    );

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Не удалось скопировать. Выделите ссылку и скопируйте вручную.");
    }
  };

  const revoke = (id: string) =>
    run(() => call(`/api/family/invites/${id}`, "DELETE"), () => {
      setLink(null);
      router.refresh();
    });

  const leave = () =>
    run(() => call("/api/family/leave", "POST", { copyChildren: hasChildren ? copyChildren : false }), () => {
      setSheet(null);
      router.refresh();
    });

  const transfer = (targetUserId: string) =>
    run(() => call("/api/family/transfer-owner", "POST", { targetUserId }), () => {
      setSheet(null);
      router.refresh();
    });

  const errorLine = error ? <p role="alert" className={SETTINGS_ERROR}>{error}</p> : null;
  const title = sheet?.kind === "invite" ? "Пригласить в семью" : sheet?.kind === "transfer" ? "Сделать владельцем?" : "Выйти из семьи?";

  return (
    <div data-testid="family-members-block">
      <ul>
        {adults.map((a) => {
          const name = adultDisplayName(a);
          const canPick = actions.canTransfer && !a.isMe;
          const content = (
            <>
              <span className={`${CIRCLE} bg-[#F6F1E9] text-[#141210]`} aria-hidden>{name.charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[17px] font-semibold text-[#141210]">{name}</span>
                <span className="block text-[14px] text-[#6F675F]">{roleLabel(a.role)}</span>
              </span>
              {canPick ? <ChevronRightIcon className="h-5 w-5 shrink-0 text-[#6F675F]" /> : null}
            </>
          );
          return (
            <li key={a.userId}>
              {canPick ? (
                <button type="button" className={`${ROW} rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]`}
                  onClick={() => open({ kind: "transfer", userId: a.userId, name })}>
                  {content}
                </button>
              ) : <div className={ROW}>{content}</div>}
            </li>
          );
        })}
        {actions.canInvite ? (
          <li>
            <button type="button" className={`${ROW} rounded-2xl text-[17px] font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]`}
              onClick={() => open({ kind: "invite" })}>
              <span className={`${CIRCLE} border-2 border-dashed border-[#EF8759] bg-[#FFF6F1] text-[#EF8759]`}><PlusIcon className="h-6 w-6" /></span>
              Пригласить взрослого
            </button>
          </li>
        ) : null}
      </ul>

      {adults.length > 1 ? (
        <p className={`mt-3 ${SETTINGS_HINT}`}>Дети и общие записи плана видны всем взрослым. Личные записи видите только вы.</p>
      ) : null}

      {invites.length > 0 ? (
        <ul className="mt-5 border-t border-[#EFE9DF] pt-2">
          {invites.map((i) => (
            <li key={i.id} className="flex min-h-14 items-center justify-between gap-3">
              <span className={SETTINGS_HINT}>Ссылка от {new Date(i.createdAt).toLocaleDateString("ru-RU")}</span>
              <button type="button" className="min-h-11 text-[15px] font-semibold text-[#B42318]" disabled={busy} onClick={() => revoke(i.id)}>
                Отозвать
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {!sheet ? errorLine : null}

      {actions.canLeave ? (
        <button type="button" className={`mt-5 ${SETTINGS_DANGER}`} onClick={() => open({ kind: "leave" })}>Выйти из семьи</button>
      ) : null}

      <BottomSheet open={sheet !== null} onOpenChange={(value) => { if (!value) open(null); }} title={title} height="auto">
        <div className="space-y-3 px-5 pb-6 pt-2">
          {sheet?.kind === "invite" && !link ? (
            <>
              <p className={SETTINGS_HINT}>Мужа, жену, бабушку или няню. Ссылка одноразовая и действует 7 дней.</p>
              <input type="email" inputMode="email" autoComplete="off" placeholder="Email (необязательно)" aria-label="Email"
                value={email} onChange={(e) => setEmail(e.target.value)} className={SETTINGS_INPUT} />
              <p className="text-[13px] text-[#6F675F]">Email нужен только чтобы отправить письмо — мы его не сохраняем.</p>
              <button type="button" className={SETTINGS_PRIMARY} disabled={busy} onClick={createInvite}>
                {email.trim() ? "Отправить приглашение" : "Создать ссылку"}
              </button>
            </>
          ) : null}

          {sheet?.kind === "invite" && link ? (
            <>
              {notice ? <p className="text-[15px] text-[#1E7A46]">{notice}</p> : null}
              <p className="break-all rounded-2xl bg-[#F6F1E9] p-4 text-[15px] text-[#141210]">{link}</p>
              <p className={SETTINGS_HINT}>Ссылка показывается один раз — позже её не восстановить.</p>
              <button type="button" className={SETTINGS_PRIMARY} onClick={copyLink}>
                <CopyIcon className="h-5 w-5" />
                {copied ? "Скопировано" : "Скопировать ссылку"}
              </button>
            </>
          ) : null}

          {sheet?.kind === "transfer" ? (
            <>
              <p className={SETTINGS_HINT}>{sheet.name} станет владельцем семьи, а вы — обычным взрослым.</p>
              <button type="button" className={SETTINGS_PRIMARY} disabled={busy} onClick={() => transfer(sheet.userId)}>Передать роль</button>
              <button type="button" className={SETTINGS_SECONDARY} disabled={busy} onClick={() => open(null)}>Отмена</button>
            </>
          ) : null}

          {sheet?.kind === "leave" ? (
            <>
              <p className={SETTINGS_HINT}>Вы создадите свою семью. Личные записи плана уйдут с вами, общие останутся у семьи. Доступ к общим данным пропадёт.</p>
              {hasChildren ? (
                <label className="flex items-start gap-3 text-[15px] text-[#141210]">
                  <input type="checkbox" checked={copyChildren} onChange={(e) => setCopyChildren(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#EF8759]" />
                  <span>Забрать копию профилей детей (дальше они будут независимы)</span>
                </label>
              ) : null}
              <button type="button" className={SETTINGS_PRIMARY} disabled={busy} onClick={leave}>Выйти</button>
              <button type="button" className={SETTINGS_SECONDARY} disabled={busy} onClick={() => open(null)}>Отмена</button>
            </>
          ) : null}

          {errorLine}
        </div>
      </BottomSheet>
    </div>
  );
}
