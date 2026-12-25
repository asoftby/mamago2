"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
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
  onClose: () => void;
};

const AGES = Array.from({ length: 18 }, (_, age) => age);
const MONTHS = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const NOT_SAVED = "Не удалось сохранить. Попробуйте ещё раз.";

const PICK = "h-12 text-[16px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] focus-visible:ring-offset-2";
const picked = (on: boolean) => (on ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210]");
const TITLE = "text-[26px] font-semibold leading-tight tracking-tight text-[#141210]";
const INPUT = "box-border h-14 w-full rounded-[18px] border border-[#CFC8BF] px-4 text-[18px] outline-none focus-visible:border-[#EF8759] focus-visible:ring-2 focus-visible:ring-[#EF8759]";
const SUBMIT = "h-14 w-full shrink-0 rounded-full bg-[#EF8759] text-[17px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#141210] disabled:opacity-40";

type Kid = { name: string; birthDate: string | null };

/** Полных лет и месяц по дате рождения — так же, как их выбирают в форме. */
function ageAndMonth(birthDate: string | null, now = new Date()): { age: number | null; month: number | null } {
  const match = birthDate ? /^(\d{4})-(\d{2})/.exec(birthDate) : null;
  if (!match) return { age: null, month: null };
  const month = Number(match[2]);
  return { age: now.getFullYear() - Number(match[1]) - (month > now.getMonth() + 1 ? 1 : 0), month };
}

async function request(url: string, method: string, body?: unknown): Promise<boolean> {
  return fetch(url, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  }).then((r) => r.ok, () => false);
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

function KidForm({ guest, personId, initial, onClose }: Omit<Props, "kind"> & { initial: Kid | null }) {
  const [start] = useState(() => ageAndMonth(initial?.birthDate ?? null));
  const [age, setAge] = useState<number | null>(start.age);
  const [month, setMonth] = useState<number | null>(start.month);
  const [name, setName] = useState(initial?.name ?? "");
  const [saving, setSaving] = useState(false);

  // Дату не трогаем, если возраст и месяц не меняли: в профиле она может быть точной до дня.
  const birthChanged = age !== start.age || month !== start.month;
  const complete = age !== null && month !== null;
  const canSave = !saving && (complete || (!!personId && !birthChanged));

  async function finish(done: Promise<boolean> | boolean) {
    setSaving(true);
    const ok = await done;
    setSaving(false);
    if (!ok) return toast.error(NOT_SAVED);
    notifyFamilyPersonasChanged();
    onClose();
  }

  function save() {
    const birth = birthChanged && age !== null && month !== null
      ? { birthYear: birthYearFor(age, month, new Date()), birthMonth: month }
      : null;
    if (guest) {
      const family = readGuestFamily();
      const kids = personId
        ? family.kids.map((kid) => (kid.id === personId ? { ...kid, name: name.trim(), ...birth } : kid))
        : [...family.kids, { id: `guest-${Date.now()}`, name: name.trim(), ...birth! }];
      return finish(writeGuestFamily({ ...family, kids }));
    }
    const body = { name: name.trim(), ...(birth && { birthPrecision: "MONTH", ...birth }) };
    return finish(personId
      ? request(`/api/children/${personId}`, "PUT", body)
      : request("/api/children", "POST", { ...body, systemInterests: [], customInterests: [] }));
  }

  function remove() {
    if (!guest) return finish(request(`/api/children/${personId}`, "DELETE"));
    const family = readGuestFamily();
    return finish(writeGuestFamily({ ...family, kids: family.kids.filter((kid) => kid.id !== personId) }));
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
      <button type="button" onClick={save} disabled={!canSave} className={SUBMIT}>
        {personId ? "Сохранить" : "Показать, что подходит"}
      </button>
      {personId && <RemoveButton onRemove={remove} />}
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

/** Добавление члена семьи: на телефоне выезжает снизу, на компьютере — окно по центру. */
export function FamilyMemberSheet({ kind, guest, personId, onClose }: Props) {
  // `undefined` — данные ребёнка из аккаунта ещё грузятся.
  const [kid, setKid] = useState<Kid | null | undefined>(() => {
    if (!personId || kind !== "kid") return null;
    if (!guest) return undefined;
    const family = readGuestFamily();
    const stored = family.kids.find((x) => x.id === personId);
    return stored ? { name: stored.name, birthDate: guestPersonas({ kids: [stored], me: null })[0]!.birthDate ?? null } : null;
  });
  useEffect(() => {
    if (kid !== undefined) return;
    let alive = true;
    fetch(`/api/children/${personId}`, { credentials: "include", cache: "no-store" })
      .then(async (r) => (r.ok ? ((await r.json()) as { child: { name: string | null; birthDate: string | null } }).child : null))
      .catch(() => null)
      .then((child) => {
        if (!alive) return;
        if (child) return setKid({ name: child.name ?? "", birthDate: child.birthDate });
        toast.error("Не удалось загрузить. Попробуйте ещё раз.");
        onClose();
      });
    return () => { alive = false; };
  }, [kid, personId, onClose]);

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
        : kid === undefined ? <div className="h-40" aria-busy="true" />
        : <KidForm guest={guest} personId={personId} initial={kid} onClose={() => change(false)} />}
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
