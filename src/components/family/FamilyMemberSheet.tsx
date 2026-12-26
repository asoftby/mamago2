"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useChildInterests } from "@/hooks/useChildInterests";
import { notifyFamilyPersonasChanged } from "@/lib/family/familyPersonaEvents";
import { birthYearFor, guestPersonas, readGuestFamily, writeGuestFamily, type GuestFamily } from "@/lib/family/guestFamily";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

export type FamilyMemberKind = "kid" | "me";

type Props = {
  kind: FamilyMemberKind;
  /** Гость сохраняет в этот браузер, вошедший — в аккаунт. Форма одна. */
  guest: boolean;
  /** Кого редактируем; без него — добавление. */
  personId?: string;
  /** Подпись кнопки при добавлении ребёнка. */
  addLabel?: string;
  onClose: () => void;
};

const AGES = Array.from({ length: 18 }, (_, age) => age);
const MONTHS = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const NOT_SAVED = "Не удалось сохранить. Попробуйте ещё раз.";

const PICK = "h-12 text-[16px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] focus-visible:ring-offset-2";
const picked = (on: boolean) => (on ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210]");
const TITLE = "text-[26px] font-semibold leading-tight tracking-tight text-[#141210]";
const INPUT = "box-border h-14 w-full shrink-0 rounded-[18px] border border-[#CFC8BF] px-4 text-[18px] outline-none focus-visible:border-[#EF8759] focus-visible:ring-2 focus-visible:ring-[#EF8759]";
const SUBMIT = "h-14 w-full shrink-0 rounded-full bg-[#EF8759] text-[17px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#141210] disabled:opacity-40";

type Kid = { name: string; birthDate: string | null; interests: string[] };
export type SavedKid = { id?: string; interests: string[] };

/** Полных лет и месяц по дате рождения — так же, как их выбирают в форме. */
function ageAndMonth(birthDate: string | null, now = new Date()): { age: number | null; month: number | null } {
  const match = birthDate ? /^(\d{4})-(\d{2})/.exec(birthDate) : null;
  if (!match) return { age: null, month: null };
  const month = Number(match[2]);
  return { age: now.getFullYear() - Number(match[1]) - (month > now.getMonth() + 1 ? 1 : 0), month };
}

/** Ответ сервера или `null`, если не получилось. */
async function request(url: string, method: string, body?: unknown): Promise<{ child?: { id?: string } } | null> {
  return fetch(url, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).then((r) => (r.ok ? r.json().catch(() => ({})) : null), () => null);
}

/** Удаление в два нажатия: вернуть удалённое нельзя. */
function RemoveButton({ onRemove }: { onRemove: () => void }) {
  const [asked, setAsked] = useState(false);
  return (
    <button type="button" onClick={asked ? onRemove : () => setAsked(true)}
      className="-mt-2 h-11 shrink-0 rounded-full text-[16px] font-medium text-[#B3261E] outline-none focus-visible:ring-2 focus-visible:ring-[#B3261E]">
      {asked ? "Точно удалить?" : "Удалить"}
    </button>
  );
}

/** Что ребёнку нравится. Необязательно. */
function Interests({ value, onToggle }: { value: string[]; onToggle: (slug: string) => void }) {
  const { interests, isLoading, error, retry } = useChildInterests();
  if (isLoading) return <div className="h-12" aria-busy="true" />;
  return (
    <div>
      <h3 className="text-[17px] font-semibold">Интересы</h3>
      <p className="mb-3 text-[14px] text-[#6F675F]">Необязательно. Так подборка будет точнее.</p>
      {error ? (
        <button type="button" onClick={retry} className="min-h-11 text-[15px] font-medium text-[#A84A22]">
          Не удалось загрузить. Повторить
        </button>
      ) : (
        <div role="group" aria-label="Интересы" className="flex flex-wrap gap-2">
          {interests.map((interest) => (
            <button key={interest.value} type="button" aria-pressed={value.includes(interest.value)} onClick={() => onToggle(interest.value)}
              className={cn(PICK, "rounded-full px-4 text-[15px]", picked(value.includes(interest.value)))}>
              {interest.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type KidFormProps = Partial<Pick<Props, "guest" | "personId">> & {
  submitLabel?: string;
  removable?: boolean;
  /** Сохранено или удалено. */
  onDone: (saved?: SavedKid) => void;
};

/**
 * Единственная форма ребёнка во всём сервисе: возраст, месяц рождения, имя и интересы.
 * Число месяца не спрашиваем. Гость сохраняет в браузер, вошедший — в аккаунт.
 */
export function KidForm({ guest = false, personId, ...rest }: KidFormProps) {
  // `undefined` — данные из аккаунта ещё грузятся, `"failed"` — не загрузились.
  const [kid, setKid] = useState<Kid | null | undefined | "failed">(() => {
    if (!personId) return null;
    if (!guest) return undefined;
    const stored = readGuestFamily().kids.find((x) => x.id === personId);
    return stored
      ? { name: stored.name, interests: stored.interests ?? [], birthDate: guestPersonas({ kids: [stored], me: null })[0]!.birthDate ?? null }
      : null;
  });
  useEffect(() => {
    if (kid !== undefined) return;
    let alive = true;
    fetch(`/api/children/${personId}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => (r.ok
        ? ((await r.json()) as { child: { name: string | null; birthDate: string | null; systemInterests?: { interestSlug: string }[] } }).child
        : null))
      .catch(() => null)
      .then((child) => {
        if (!alive) return;
        setKid(child
          ? { name: child.name ?? "", birthDate: child.birthDate, interests: child.systemInterests?.map((i) => i.interestSlug) ?? [] }
          : "failed");
      });
    return () => { alive = false; };
  }, [kid, personId]);

  if (kid === undefined) return <div className="h-40" aria-busy="true" />;
  if (kid === "failed") {
    return (
      <button type="button" onClick={() => setKid(undefined)} className="min-h-11 text-[16px] font-medium text-[#A84A22]">
        Не удалось загрузить. Повторить
      </button>
    );
  }
  return <KidFields {...rest} guest={guest} personId={personId} initial={kid} />;
}

function KidFields({ guest, personId, initial, submitLabel = "Сохранить", removable, onDone }: KidFormProps & { initial: Kid | null }) {
  const [start] = useState(() => ageAndMonth(initial?.birthDate ?? null));
  const [age, setAge] = useState<number | null>(start.age);
  const [month, setMonth] = useState<number | null>(start.month);
  const [name, setName] = useState(initial?.name ?? "");
  const [interests, setInterests] = useState<string[]>(initial?.interests ?? []);
  const [interestsChanged, setInterestsChanged] = useState(false);
  const [saving, setSaving] = useState(false);

  // Дату не трогаем, если возраст и месяц не меняли: в профиле она может быть точной до дня.
  const birthChanged = age !== start.age || month !== start.month;
  const complete = age !== null && month !== null;
  const canSave = !saving && (complete || (!!personId && !birthChanged));

  function toggle(slug: string) {
    setInterestsChanged(true);
    setInterests((prev) => (prev.includes(slug) ? prev.filter((x) => x !== slug) : [...prev, slug]));
  }

  async function finish(work: Promise<SavedKid | null>) {
    setSaving(true);
    const saved = await work;
    setSaving(false);
    if (!saved) return toast.error(NOT_SAVED);
    notifyFamilyPersonasChanged();
    onDone(saved);
  }

  async function store(): Promise<SavedKid | null> {
    const birth = birthChanged && age !== null && month !== null
      ? { birthYear: birthYearFor(age, month, new Date()), birthMonth: month }
      : null;
    if (guest) {
      const family = readGuestFamily();
      const id = personId ?? `guest-${Date.now()}`;
      const kids = personId
        ? family.kids.map((kid) => (kid.id === id ? { ...kid, name: name.trim(), interests, ...birth } : kid))
        : [...family.kids, { id, name: name.trim(), interests, ...birth! }];
      return writeGuestFamily({ ...family, kids }) ? { id, interests } : null;
    }
    const result = await request(personId ? `/api/children/${personId}` : "/api/children", personId ? "PUT" : "POST", {
      name: name.trim(),
      ...(birth && { birthPrecision: "MONTH", ...birth }),
      // Без поля сервер не трогает интересы.
      ...((!personId || interestsChanged) && { systemInterests: interests }),
    });
    return result && { id: personId ?? result.child?.id, interests };
  }

  async function remove(): Promise<SavedKid | null> {
    if (!guest) return (await request(`/api/children/${personId}`, "DELETE")) && { interests: [] };
    const family = readGuestFamily();
    return writeGuestFamily({ ...family, kids: family.kids.filter((kid) => kid.id !== personId) }) ? { interests: [] } : null;
  }

  return (
    <>
      <div role="group" aria-label="Возраст" className="grid grid-cols-6 gap-2">
        {AGES.map((n) => (
          <button key={n} type="button" aria-pressed={age === n} onClick={() => setAge(n)} className={cn(PICK, "rounded-2xl", picked(age === n))}>
            {n}
          </button>
        ))}
      </div>
      <div>
        <h3 className="text-[17px] font-semibold">Месяц рождения</h3>
        <p className="mb-3 text-[14px] text-[#6F675F]">Заранее предложим идеи к празднику. Число не нужно.</p>
        <div role="group" aria-label="Месяц рождения" className="grid grid-cols-6 gap-2">
          {MONTHS.map((label, index) => (
            <button key={label} type="button" aria-pressed={month === index + 1} onClick={() => setMonth(index + 1)}
              className={cn(PICK, "rounded-2xl text-[15px]", picked(month === index + 1))}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <input aria-label="Имя ребёнка, необязательно" placeholder="Имя, если хотите" maxLength={50} value={name}
        onChange={(e) => setName(e.target.value)} className={INPUT} />
      <Interests value={interests} onToggle={toggle} />
      {/* Кнопка всегда под рукой: с интересами форма длиннее экрана. */}
      <div className="sticky bottom-[calc(-1*max(1.5rem,env(safe-area-inset-bottom)))] -my-2 shrink-0 bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
        <button type="button" onClick={() => finish(store())} disabled={!canSave} className={SUBMIT}>
          {submitLabel}
        </button>
      </div>
      {removable && <RemoveButton onRemove={() => finish(remove())} />}
    </>
  );
}

function MeForm({ personId, onClose }: Pick<Props, "personId" | "onClose">) {
  const [current] = useState(() => (personId ? readGuestFamily().me : null));
  const [options, setOptions] = useState<Array<{ id: string; title: string }> | null>(null);
  const [likes, setLikes] = useState<string[]>(current?.preferenceSignalIds ?? []);
  const [name, setName] = useState(current?.name ?? "");

  useEffect(() => {
    let alive = true;
    fetch("/api/public/signals/adult-persona")
      .then((r) => r.json() as Promise<{ preferenceSignals?: Array<{ id: string; title: string }> }>)
      .then((data) => { if (alive) setOptions(data.preferenceSignals ?? []); })
      .catch(() => { if (alive) setOptions([]); });
    return () => { alive = false; };
  }, []);

  const toggle = (id: string) => setLikes((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev));

  function store(me: GuestFamily["me"]) {
    const ok = writeGuestFamily({ ...readGuestFamily(), me });
    if (!ok) return toast.error(NOT_SAVED);
    notifyFamilyPersonasChanged();
    onClose();
  }

  return (
    <>
      {options === null ? <div className="h-12" aria-busy="true" /> : (
        <div role="group" aria-label="Что вы любите, до трёх" className="flex flex-wrap gap-2">
          {options.map((option) => (
            <button key={option.id} type="button" aria-pressed={likes.includes(option.id)} onClick={() => toggle(option.id)}
              className={cn(PICK, "rounded-full px-5", picked(likes.includes(option.id)))}>
              {option.title}
            </button>
          ))}
        </div>
      )}
      <input aria-label="Ваше имя, необязательно" placeholder="Ваше имя, если хотите" maxLength={50} value={name}
        onChange={(e) => setName(e.target.value)} className={INPUT} />
      <button type="button" onClick={() => store({ name: name.trim(), preferenceSignalIds: likes })}
        disabled={options === null || (options.length > 0 && likes.length === 0)} className={SUBMIT}>
        Готово
      </button>
      {personId && <RemoveButton onRemove={() => store(null)} />}
    </>
  );
}

/** Добавление и изменение члена семьи: на телефоне выезжает снизу, на компьютере — окно по центру. */
export function FamilyMemberSheet({ kind, guest, personId, addLabel, onClose }: Props) {
  const [open, setOpen] = useState(true);
  const title = personId ? "Изменить" : kind === "kid" ? "Сколько лет ребёнку?" : "А что любите вы?";
  const closing = useRef<number | undefined>(undefined);
  // Если открыли другую форму раньше, чем уехала эта, отложенное закрытие не должно закрыть новую.
  useEffect(() => () => window.clearTimeout(closing.current), []);
  const change = (next: boolean) => {
    setOpen(next);
    // Ждём, пока окно уедет, и только потом убираем его.
    if (!next) closing.current = window.setTimeout(onClose, 300);
  };
  const body = (
    <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
      {kind === "me" && !personId && <p className="-mt-3 text-[16px] text-[#6F675F]">Чтобы выходные нравились не только детям.</p>}
      {kind === "me" ? <MeForm personId={personId} onClose={() => change(false)} />
        : <KidForm guest={guest} personId={personId} removable={!!personId}
            submitLabel={personId ? undefined : addLabel} onDone={() => change(false)} />}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="flex max-h-[92vh] max-w-md flex-col gap-4 overflow-hidden bg-white p-0 pt-6" aria-describedby={undefined}>
        <DialogTitle className={cn(TITLE, "px-6 pr-14 text-left")}>{title}</DialogTitle>
        {body}
      </DialogContent>
    </Dialog>
  );
}
