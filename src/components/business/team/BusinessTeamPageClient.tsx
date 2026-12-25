"use client";

import { useCallback, useEffect, useState } from "react";
import { BusinessInviteStatus, BusinessMemberRole } from "@prisma/client";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { StickyAddButton } from "@/components/business/shared/StickyAddButton";
import { FIELD, LABEL, SELECT, SUBMIT } from "@/components/business/shared/modalFields";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { TEAM_POSITIONS } from "@/lib/business/teamPositions";

type MemberRow = {
  id: string;
  role: BusinessMemberRole;
  title: string | null;
  isActive: boolean;
  createdAt: string;
  user: { id: string; email: string; displayName: string | null };
};

type InviteRow = {
  id: string;
  email: string;
  role: BusinessMemberRole;
  status: BusinessInviteStatus;
  title: string | null;
  createdAt: string;
  expiresAt: string;
};

const ROLE_LABEL: Record<BusinessMemberRole, string> = {
  OWNER: "Владелец",
  MANAGER: "Менеджер",
};

const day = (iso: string) => new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

const LINK = "min-h-11 text-[14px] font-semibold text-[#0369A1] disabled:opacity-60";
const DANGER = "min-h-11 text-[14px] font-semibold text-[#9B1C31] disabled:opacity-60";

function Person({ name, note, tone = "text-[#8a8179]", children }: { name: string; note: string; tone?: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3 py-3">
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[16px] font-semibold text-[#141210]">
        {name.charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] font-semibold text-[#141210]">{name}</p>
        <p className={cn("break-words text-[13px] leading-5", tone)}>{note}</p>
        {children ? <div className="flex flex-wrap gap-x-5">{children}</div> : null}
      </div>
    </li>
  );
}

interface Props {
  businessId: string;
  isOwner: boolean;
  inviteNotice?: string;
}

export function BusinessTeamPageClient({ businessId, isOwner, inviteNotice }: Props) {
  const [members, setMembers] = useState<MemberRow[] | null>(null);
  const [invites, setInvites] = useState<InviteRow[] | null>(null);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [loadingInvites, setLoadingInvites] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [position, setPosition] = useState("");
  const [customPosition, setCustomPosition] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [devInviteHint, setDevInviteHint] = useState<string | null>(null);

  const { toast } = useToast();

  const loadMembers = useCallback(async () => {
    setLoadingMembers(true);
    setError(null);
    const res = await fetch(`/api/businesses/${businessId}/members`);
    if (!res.ok) {
      setError("Не удалось загрузить команду");
      setMembers([]);
      setLoadingMembers(false);
      return;
    }
    const data = await res.json();
    setMembers(data.members ?? []);
    setLoadingMembers(false);
  }, [businessId]);

  const loadInvites = useCallback(async () => {
    setLoadingInvites(true);
    const res = await fetch(`/api/businesses/${businessId}/invites`);
    if (!res.ok) {
      setInvites([]);
      setLoadingInvites(false);
      return;
    }
    const data = await res.json();
    setInvites(data.invites ?? []);
    setLoadingInvites(false);
  }, [businessId]);

  useEffect(() => {
    async function loadInitialData() {
      await Promise.all([loadMembers(), loadInvites()]);
    }

    void loadInitialData();
  }, [loadMembers, loadInvites]);

  async function handleDeactivate(memberId: string) {
    if (
      !confirm(
        "Отключить доступ менеджера? Пользователь потеряет доступ к кабинету этого бизнеса.",
      )
    ) {
      return;
    }
    setBusyId(memberId);
    setError(null);
    const res = await fetch(
      `/api/businesses/${businessId}/members/${memberId}/deactivate`,
      { method: "POST" },
    );
    setBusyId(null);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(
        typeof j.error === "string"
          ? mapDeactivateError(j.error)
          : "Не удалось отключить доступ",
      );
      return;
    }
    await loadMembers();
  }

  function mapDeactivateError(code: string): string {
    switch (code) {
      case "CANNOT_DEACTIVATE_OWNER":
        return "Нельзя отключить владельца";
      case "CANNOT_DEACTIVATE_SELF":
        return "Нельзя отключить доступ у самого себя";
      case "NOT_FOUND":
        return "Участник не найден";
      default:
        return "Не удалось отключить доступ";
    }
  }

  async function handleRevoke(inviteId: string) {
    if (!confirm("Отозвать приглашение?")) return;
    setBusyId(inviteId);
    setError(null);
    const res = await fetch(
      `/api/businesses/${businessId}/invites/${inviteId}/revoke`,
      { method: "POST" },
    );
    setBusyId(null);
    if (!res.ok) {
      setError("Не удалось отозвать приглашение");
      toast({
        title: "Ошибка",
        description: "Не удалось отозвать приглашение",
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Приглашение отозвано",
      description: "Вы можете отправить новое приглашение на этот email",
    });
    await loadInvites();
  }

  async function handleResend(inviteId: string) {
    setBusyId(inviteId);
    setError(null);
    const res = await fetch(
      `/api/businesses/${businessId}/invites/${inviteId}/resend`,
      { method: "POST" },
    );
    setBusyId(null);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      const errorMsg = j.error === "EXPIRED" 
        ? "Приглашение истекло. Отправьте новое приглашение."
        : "Не удалось отправить приглашение повторно";
      setError(errorMsg);
      toast({
        title: "Ошибка",
        description: errorMsg,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Приглашение отправлено",
      description: "Email с приглашением отправлен повторно",
    });
    await loadInvites();
  }

  async function handleDelete(inviteId: string) {
    if (!confirm("Удалить это приглашение из истории?")) return;
    setBusyId(inviteId);
    setError(null);
    const res = await fetch(
      `/api/businesses/${businessId}/invites/${inviteId}/delete`,
      { method: "DELETE" },
    );
    setBusyId(null);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      const errorMsg = j.error === "CANNOT_DELETE_ACTIVE"
        ? "Нельзя удалить активное приглашение. Сначала отзовите его."
        : "Не удалось удалить приглашение";
      setError(errorMsg);
      toast({
        title: "Ошибка",
        description: errorMsg,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Приглашение удалено",
      description: "Запись удалена из истории",
    });
    await loadInvites();
  }

  async function handleInviteAgain(invite: InviteRow) {
    if (!confirm(`Отправить новое приглашение на ${invite.email}?`)) return;
    
    setSubmitting(true);
    setError(null);
    setDevInviteHint(null);
    const res = await fetch(`/api/businesses/${businessId}/invites`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: invite.email,
        position: invite.title || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSubmitting(false);
    if (!res.ok) {
      const errorMsg = mapInviteCreateError(data.error);
      setError(errorMsg);
      toast({
        title: "Ошибка",
        description: errorMsg,
        variant: "destructive",
      });
      return;
    }
    
    toast({
      title: "Приглашение отправлено",
      description: `Новое приглашение отправлено на ${invite.email}`,
    });
    
    await loadInvites();
    if (
      process.env.NODE_ENV === "development" &&
      data.invite &&
      typeof data.invite.acceptUrl === "string"
    ) {
      setDevInviteHint(`Ссылка для теста (dev): ${data.invite.acceptUrl}`);
    }
  }

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    
    // Validate custom position if "Другое" is selected
    if (position === "custom" && !customPosition.trim()) {
      setError("Укажите должность");
      toast({
        title: "Ошибка",
        description: "Укажите должность",
        variant: "destructive",
      });
      return;
    }
    
    setSubmitting(true);
    setError(null);
    setDevInviteHint(null);
    
    // Determine final position value
    const finalPosition = position === "custom" 
      ? customPosition.trim() 
      : position 
        ? TEAM_POSITIONS.find(p => p.value === position)?.label 
        : undefined;
    
    const res = await fetch(`/api/businesses/${businessId}/invites`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: email.trim(),
        position: finalPosition,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSubmitting(false);
    if (!res.ok) {
      const errorMsg = mapInviteCreateError(data.error);
      setError(errorMsg);
      toast({
        title: "Ошибка",
        description: errorMsg,
        variant: "destructive",
      });
      return;
    }
    
    setInviting(false);
    setEmail("");
    setPosition("");
    setCustomPosition("");
    
    toast({
      title: "Приглашение отправлено",
      description: `Email с приглашением отправлен на ${email}`,
    });
    await loadInvites();
    if (
      process.env.NODE_ENV === "development" &&
      data.invite &&
      typeof data.invite.acceptUrl === "string"
    ) {
      setDevInviteHint(`Ссылка для теста (dev): ${data.invite.acceptUrl}`);
    }
  }

  function mapInviteCreateError(code: unknown): string {
    if (code === "DUPLICATE_PENDING") {
      return "Для этого email уже есть активное приглашение";
    }
    if (code === "ALREADY_MEMBER") {
      return "Пользователь уже есть в команде";
    }
    if (code === "INVALID_EMAIL") {
      return "Укажите корректный email";
    }
    return "Не удалось отправить приглашение";
  }

  function isInviteActive(invite: InviteRow): boolean {
    if (invite.status !== BusinessInviteStatus.PENDING) return false;
    return new Date(invite.expiresAt) > new Date();
  }

  // Принятые приглашения уже видны участниками — второй раз их не показываем.
  const waiting = (invites ?? []).filter((invite) => invite.status !== BusinessInviteStatus.ACCEPTED);
  const banner = "rounded-[20px] bg-[#F6F1E9] px-4 py-3 text-[14px] text-[#141210]";

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <BusinessSectionHeader title="Моя команда" />

      {error && !inviting ? <p role="alert" className="text-[14px] text-[#9B1C31]">{error}</p> : null}
      {inviteNotice === "accepted" ? <p role="status" className={banner}>Приглашение принято. Добро пожаловать в команду.</p> : null}
      {inviteNotice === "already-member" ? <p role="status" className={banner}>Вы уже состоите в команде.</p> : null}
      {process.env.NODE_ENV === "development" && devInviteHint ? <p className={`${banner} break-all text-[12px]`}>{devInviteHint}</p> : null}

      {loadingMembers || loadingInvites ? <p className="py-10 text-center text-[15px] text-[#8a8179]">Загружаем…</p> : null}

      <ul className="divide-y divide-[#EFE9DF]">
        {members?.map((member) => (
          <Person key={member.id}
            name={member.user.displayName?.trim() || member.user.email}
            note={[ROLE_LABEL[member.role], member.title, member.user.displayName?.trim() ? member.user.email : null, member.isActive ? null : "доступ отключён"].filter(Boolean).join(" · ")}>
            {isOwner && member.role === BusinessMemberRole.MANAGER && member.isActive ? (
              <button type="button" className={DANGER} disabled={busyId === member.id} onClick={() => void handleDeactivate(member.id)}>Отключить доступ</button>
            ) : null}
          </Person>
        ))}
        {waiting.map((invite) => {
          const active = isInviteActive(invite);
          const state = active ? `Приглашение отправлено · ждёт ответа до ${day(invite.expiresAt)}`
            : invite.status === BusinessInviteStatus.REVOKED ? "Приглашение отозвано" : "Приглашение истекло";
          return (
            <Person key={invite.id} name={invite.email} tone={active ? "text-[#C2410C]" : undefined}
              note={[state, invite.title].filter(Boolean).join(" · ")}>
              {!isOwner ? null : active ? (
                <>
                  <button type="button" className={LINK} disabled={busyId === invite.id} onClick={() => void handleResend(invite.id)}>Отправить ещё раз</button>
                  <button type="button" className={DANGER} disabled={busyId === invite.id} onClick={() => void handleRevoke(invite.id)}>Отозвать</button>
                </>
              ) : (
                <>
                  <button type="button" className={LINK} disabled={busyId === invite.id || submitting} onClick={() => void handleInviteAgain(invite)}>Пригласить снова</button>
                  <button type="button" className={DANGER} disabled={busyId === invite.id} onClick={() => void handleDelete(invite.id)}>Удалить</button>
                </>
              )}
            </Person>
          );
        })}
      </ul>

      {isOwner ? <StickyAddButton label="Пригласить менеджера" onClick={() => { setError(null); setInviting(true); }} /> : null}

      <ResponsiveOverlay
        open={inviting}
        onOpenChange={(open) => { if (!submitting) setInviting(open); }}
        heightMode="content"
        a11yTitle="Пригласить менеджера"
        title="Пригласить менеджера"
        sheetContentClassName="bg-[#FBF8F4]"
        dialogContentClassName="bg-[#FBF8F4]"
        bodyClassName="px-4 pb-4 pt-2"
        footer={
          <div className="p-3">
            <button type="submit" form="team-invite" disabled={submitting} className={SUBMIT}>
              {submitting ? "Отправляем…" : "Отправить приглашение"}
            </button>
          </div>
        }
      >
        <form id="team-invite" onSubmit={(e) => void handleInviteSubmit(e)} className="space-y-3">
          <label className={LABEL}>
            Email
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@company.com" className={FIELD} />
          </label>
          <label className={LABEL}>
            Должность (необязательно)
            <select value={position} onChange={(e) => { setPosition(e.target.value); if (e.target.value !== "custom") setCustomPosition(""); }} className={SELECT}>
              <option value="">Не указана</option>
              {TEAM_POSITIONS.map((pos) => <option key={pos.value} value={pos.value}>{pos.label}</option>)}
            </select>
          </label>
          {position === "custom" ? (
            <label className={LABEL}>
              Укажите должность
              <input value={customPosition} onChange={(e) => setCustomPosition(e.target.value)} placeholder="Например, координатор мероприятий" maxLength={80} className={FIELD} />
            </label>
          ) : null}
          <p className="text-[13px] leading-5 text-[#6F675F]">Менеджер сможет управлять публикациями и настройками после того, как примет приглашение из письма.</p>
          {error && inviting ? <p role="alert" className="text-[14px] text-[#9B1C31]">{error}</p> : null}
        </form>
      </ResponsiveOverlay>
    </div>
  );
}
