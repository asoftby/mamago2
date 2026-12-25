"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { BirthdayBuilderWithGate } from "../hooks/useBirthdayBuilderWithGate";
import type { BirthdayAgeSignalsState } from "../hooks/useBirthdayAgeSignals";
import type { PartyForChild } from "../types/builder";
import {
  chipLabelForAgeOption,
  filterAgeOptionsForBirthdayBuilder,
  mapSignalToBuilderAgeGroup,
  pickAgeSignalOptionForYears,
} from "../lib/ageSignalMapper";
import { ageYearsFromBirthDate, formatYearsRu } from "../lib/partyChildUtils";
import { SYSTEM_INTERESTS } from "@/lib/config/interests";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Check } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { SavedProfileChildCard } from "./SavedProfileChildCard";
import { DatePicker } from "@/components/ui/date-picker";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { buildAuthUrl } from "@/lib/auth/redirectTo";
import { persistBirthdayProfileChild } from "../lib/persistProfileChild";
import { invalidateProfileChildren, loadProfileChildren } from "../lib/profileChildrenRequest";
import { useAuthMe } from "../hooks/useAuthMe";
import {
  exactProfileChildToParty,
  profileChildLabel,
  type ProfileChildPayload,
} from "../lib/profileChildSelection";

type BuilderHook = BirthdayBuilderWithGate;

const CHILD_PICKER_TITLE = "Выберите, для кого праздник";
const CHILD_PICKER_DESCRIPTION =
  "Мы используем возраст и интересы ребёнка для более точного подбора праздника";

function ChildPickerPanelSections({
  variant,
  loadingChildren,
  isLoggedIn,
  profileChildren,
  partyForChild,
  loginHref,
  onPickRow,
  onClearSelection,
  onEdit,
  onAdd,
}: {
  variant: "dialog" | "sheet";
  loadingChildren: boolean;
  isLoggedIn: boolean;
  profileChildren: ApiChild[];
  partyForChild: PartyForChild | null;
  loginHref: string;
  onPickRow: (c: ApiChild) => void;
  onClearSelection: () => void;
  onEdit: () => void;
  onAdd: () => void;
}) {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {loadingChildren ? (
          <div className="space-y-2 px-1 py-2">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-12 rounded-xl bg-muted/50 animate-pulse"
              />
            ))}
          </div>
        ) : !isLoggedIn && profileChildren.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground leading-relaxed">
            <Link
              href={loginHref}
              className="font-medium text-[#EF8759] underline underline-offset-2 hover:text-[#d9733f]"
            >
              Войдите в аккаунт
            </Link>
            , чтобы подтянуть детей из профиля, или добавьте ребёнка вручную ниже.
          </p>
        ) : isLoggedIn && profileChildren.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">
            В профиле пока нет детей. Добавьте ребёнка ниже.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5" aria-label="Список детей">
            {profileChildren.map((c) => {
              const rowLabel = profileChildLabel(c).replace(" — ", " · ");
              const selected = isProfileChildRowSelected(partyForChild, c);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onPickRow(c)}
                    aria-pressed={selected}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition-colors",
                      selected
                        ? "bg-orange-50 text-foreground ring-1 ring-[#EF8759]/30"
                        : "hover:bg-muted/60 active:bg-muted/80",
                    )}
                  >
                    <span className="min-w-0 truncate">{rowLabel}</span>
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center"
                      aria-hidden
                    >
                      {selected ? (
                        <Check className="h-5 w-5 text-[#EF8759]" />
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div
        className={cn(
          "flex flex-col gap-2 border-t border-border/50 px-4 pt-3",
          variant === "sheet"
            ? "pb-[max(1rem,env(safe-area-inset-bottom))]"
            : "pb-4",
        )}
      >
        {partyForChild && (
          <button
            type="button"
            onClick={onClearSelection}
            className="w-full py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Продолжить без выбора ребёнка
          </button>
        )}
        {partyForChild && (
          <button
            type="button"
            onClick={onEdit}
            className="w-full rounded-lg border border-border bg-background py-2.5 text-sm font-medium text-foreground hover:bg-muted/50 transition-colors"
          >
            Изменить данные
          </button>
        )}
        <button
          type="button"
          onClick={onAdd}
          className={cn(
            "w-full rounded-[20px] border-2 border-dashed border-[#CFC8BF] py-3 text-sm font-semibold",
            "text-muted-foreground hover:text-foreground hover:border-[#EF8759]/50 hover:bg-orange-50/20",
            "transition-colors",
          )}
        >
          + Добавить ребёнка
        </button>
      </div>
    </>
  );
}

type ApiChild = ProfileChildPayload;

function birthIsoFromApi(d: string): string {
  if (!d) return "";
  return d.slice(0, 10);
}

function childToParty(c: ApiChild): PartyForChild {
  return exactProfileChildToParty(c);
}

function applyAgeFromBirthDate(
  birthDateIso: string,
  ageOptions: ReturnType<typeof filterAgeOptionsForBirthdayBuilder>,
  setBasics: BuilderHook["setBasics"],
) {
  const years = ageYearsFromBirthDate(birthDateIso);
  const opt = pickAgeSignalOptionForYears(years, ageOptions);
  if (!opt) return;
  const ageGroup = mapSignalToBuilderAgeGroup(opt);
  setBasics({
    ageGroup,
    selectedAgeSignalId: opt.id,
    selectedAgeLabel: chipLabelForAgeOption(opt),
  });
}

function isProfileChildRowSelected(
  party: PartyForChild | null,
  child: ApiChild,
): boolean {
  return Boolean(party?.profileChildId && party.profileChildId === child.id);
}

interface PartyForChildSectionProps {
  builder: BuilderHook;
  ageSignals: BirthdayAgeSignalsState;
}

function PartyForChildSectionInner({
  builder,
  ageSignals,
}: PartyForChildSectionProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  // The signed-in user comes from the shared AuthProvider: no second /api/auth/me.
  const { user: authUser, isAuthenticated, isLoading: authLoading } = useAuthMe();
  const authUserId = isAuthenticated ? authUser?.id ?? null : null;
  const authDisplayName = isAuthenticated ? authUser?.displayName ?? null : null;
  const bbAuthActive = searchParams.get("bbAuth") === "1";

  const {
    state,
    setPartyForChild,
    setBasics,
    postLoginRefinementChild,
    clearPostLoginRefinementChild,
  } = builder;
  const partyForChild = state.quiz.partyForChild;

  const { options: rawAgeOptions, loading: ageLoading } = ageSignals;
  const ageOptions = useMemo(
    () => filterAgeOptionsForBirthdayBuilder(rawAgeOptions),
    [rawAgeOptions],
  );

  const [children, setChildren] = useState<ApiChild[]>([]);
  const [adults, setAdults] = useState<Array<{userId: string; displayName: string | null; isMe: boolean}>>([]);
  const [freeOpen, setFreeOpen] = useState(false);
  const [freeName, setFreeName] = useState("");
  const [freeAge, setFreeAge] = useState("");
  const guestRecipient =
    state.quiz.partyForChild?.recipientType === "guest"
      ? state.quiz.partyForChild
      : null;
  const openFreeEditor = useCallback(() => {
    // После «Назад» показываем ранее введённые данные, а не пустую форму.
    if (guestRecipient) {
      setFreeName(guestRecipient.name === "Гость" ? "" : guestRecipient.name);
      setFreeAge(
        guestRecipient.statedAgeYears == null
          ? ""
          : String(guestRecipient.statedAgeYears),
      );
    }
    setFreeOpen((value) => !value);
  }, [guestRecipient]);
  const [allInterestsOpen, setAllInterestsOpen] = useState(false);
  const [adultLoading, setAdultLoading] = useState(true);
  useEffect(() => {
    // A guest has no family: skip the request instead of collecting a 401.
    if (!authUserId) {
      setAdults([]);
      setAdultLoading(false);
      return;
    }
    let cancelled = false;
    setAdultLoading(true);
    fetch("/api/family", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => res.ok ? res.json() : null).catch(() => null)
      .then((data) => {
        if (cancelled) return;
        const familyAdults: Array<{userId: string; displayName: string | null; isMe: boolean}> =
          Array.isArray(data?.family?.adults) ? data.family.adults : [];
        if (!familyAdults.some((adult) => adult.userId === authUserId)) {
          familyAdults.unshift({ userId: authUserId, displayName: authDisplayName, isMe: true });
        }
        setAdults(familyAdults);
      })
      .catch(() => { if (!cancelled) setAdults([]); })
      .finally(() => { if (!cancelled) setAdultLoading(false); });
    return () => { cancelled = true; };
  }, [authUserId, authDisplayName]);

  const [loadingChildren, setLoadingChildren] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");
  const [editingProfileChild, setEditingProfileChild] = useState<ApiChild | null>(null);
  const [addModalLead, setAddModalLead] = useState<"default" | "postLogin">(
    "default",
  );
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [interestPick, setInterestPick] = useState<Set<string>>(new Set());
  const [savingProfile, setSavingProfile] = useState(false);

  const [savePromptOpen, setSavePromptOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const appliedAgeForChildKey = useRef<string | null>(null);
  /** Один ребёнок в профиле — автовыбор один раз при загрузке, без повторного навязывания после «Сбросить» */
  const didAutoSelectSingleProfileChildRef = useRef(false);

  const isDesktop = useMediaQuery("(min-width: 768px)");

  const loginHref = useMemo(() => {
    const qs = searchParams.toString();
    const full = `${pathname}${qs ? `?${qs}` : ""}`;
    return buildAuthUrl({ redirectTo: full });
  }, [pathname, searchParams]);

  /** Обычная загрузка детей; при bbAuth=1 список подтягивает сценарий после логина */
  // Runs when the account changes, not on every URL change of the builder.
  useEffect(() => {
    if (bbAuthActive) return;
    if (authLoading) return;
    if (!authUserId) {
      // Signed out: drop the shared read so no children stay in memory.
      invalidateProfileChildren();
      setIsLoggedIn(false);
      setChildren([]);
      setLoadingChildren(false);
      return;
    }
    let cancelled = false;
    void loadProfileChildren(authUserId).then((result) => {
      if (cancelled) return;
      setIsLoggedIn(result.loggedIn);
      setChildren(result.children);
      setLoadingChildren(false);
    });
    return () => {
      cancelled = true;
    };
  }, [bbAuthActive, authUserId, authLoading]);

  const toggleInterest = useCallback((slug: string) => {
    setInterestPick((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }, []);

  const resetModal = useCallback(() => {
    setName("");
    setBirthDate("");
    setInterestPick(new Set());
    setEditingProfileChild(null);
  }, []);

  const handleSelectChild = useCallback(
    (c: ApiChild) => {
      if (c.birthPrecision !== "DAY") {
        setModalMode("edit");
        setEditingProfileChild(c);
        setName(c.name?.trim() ?? "");
        setBirthDate("");
        setInterestPick(new Set(c.systemInterests?.map((x) => x.interestSlug).filter(Boolean) ?? []));
        setModalOpen(true);
        toast.message("Уточните полную дату рождения для праздника");
        return;
      }
      const party = childToParty(c);
      setPartyForChild(party);
    },
    [setPartyForChild],
  );

  /** Редактирование из карточки: не смешиваем с выбором — отдельная кнопка с stopPropagation */
  const handleEditChildCard = useCallback(
    (c: ApiChild) => {
      setModalMode("edit");
      setEditingProfileChild(c);
      setName(c.name?.trim() ?? "");
      setBirthDate(c.birthPrecision === "DAY" ? birthIsoFromApi(c.birthDate) : "");
      setInterestPick(
        new Set(
          c.systemInterests?.map((x) => x.interestSlug).filter(Boolean) ?? [],
        ),
      );
      setModalOpen(true);
    },
    [],
  );

  /** Один ребёнок в профиле — сразу в сценарии и в selected-state карточки */
  useEffect(() => {
    if (loadingChildren || !isLoggedIn) return;
    if (children.length !== 1 || adults.length > 0 || adultLoading) return;
    if (partyForChild) return;
    if (didAutoSelectSingleProfileChildRef.current) return;
    const only = children[0];
    if (!only) return;
    didAutoSelectSingleProfileChildRef.current = true;
    handleSelectChild(only);
  }, [
    loadingChildren,
    isLoggedIn,
    children,
    adults.length,
    adultLoading,
    partyForChild,
    handleSelectChild,
  ]);

  const openAddModal = useCallback(
    (opts?: { variant?: "postLogin" }) => {
      setModalMode("add");
      resetModal();
      setAddModalLead(opts?.variant === "postLogin" ? "postLogin" : "default");
      setModalOpen(true);
    },
    [resetModal],
  );

  const openChildPicker = useCallback(() => {
    setPickerOpen(true);
  }, []);

  const handlePickChildRow = useCallback(
    (c: ApiChild) => {
      handleSelectChild(c);
      setPickerOpen(false);
    },
    [handleSelectChild],
  );

  const handleClear = useCallback(() => {
    appliedAgeForChildKey.current = null;
    setPartyForChild(null);
    setBasics({ ageGroup: null });
    setSavePromptOpen(false);
  }, [setPartyForChild, setBasics]);

  const openEditModal = useCallback(() => {
    const p = state.quiz.partyForChild;
    if (!p) return;
    setModalMode("edit");
    setEditingProfileChild(
      p.profileChildId ? children.find((child) => child.id === p.profileChildId) ?? null : null,
    );
    setName(p.name);
    setBirthDate(p.birthDateIso);
    setInterestPick(new Set(p.interestSlugs));
    setModalOpen(true);
  }, [state.quiz.partyForChild, children]);

  useEffect(() => {
    const child = postLoginRefinementChild;
    if (!child) return;
    setModalMode("edit");
    setEditingProfileChild(child);
    setName(child.name?.trim() ?? "");
    setBirthDate("");
    setInterestPick(new Set(child.systemInterests?.map((item) => item.interestSlug).filter(Boolean) ?? []));
    setModalOpen(true);
    clearPostLoginRefinementChild();
    toast.message("Уточните полную дату рождения для праздника");
  }, [postLoginRefinementChild, clearPostLoginRefinementChild]);

  const handleAddFromPicker = useCallback(() => {
    setPickerOpen(false);
    openAddModal();
  }, [openAddModal]);

  const handleEditFromPicker = useCallback(() => {
    setPickerOpen(false);
    openEditModal();
  }, [openEditModal]);

  const handleClearFromPicker = useCallback(() => {
    handleClear();
    setPickerOpen(false);
  }, [handleClear]);

  const postLoginBbAuthRef = useRef(false);

  /** После логина с ?bbAuth=1: подтянуть детей и сразу продолжить сценарий */
  useEffect(() => {
    if (searchParams.get("bbAuth") !== "1") return;
    if (postLoginBbAuthRef.current) return;
    // Wait until AuthProvider knows the account; never read children for an
    // unresolved sign-in.
    if (authLoading) return;

    const dropAuthParam = () => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("bbAuth");
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    };
    if (!authUserId) {
      // The sign-in did not finish: stay a guest, do not claim success.
      postLoginBbAuthRef.current = true;
      setIsLoggedIn(false);
      setChildren([]);
      setLoadingChildren(false);
      dropAuthParam();
      return;
    }

    let cancelled = false;
    (async () => {
      const result = await loadProfileChildren(authUserId);
      if (cancelled) return;
      const list: ApiChild[] = result.children;
      setIsLoggedIn(result.loggedIn);
      setChildren(list);
      setLoadingChildren(false);

      postLoginBbAuthRef.current = true;
      dropAuthParam();
      if (!result.loggedIn) return;

      toast.success("Вы вошли в аккаунт");

      if (list.length === 0) {
        openAddModal({ variant: "postLogin" });
      } else if (list.length === 1) {
        didAutoSelectSingleProfileChildRef.current = true;
        handleSelectChild(list[0]!);
      } else {
        setPickerOpen(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    searchParams,
    pathname,
    router,
    handleSelectChild,
    openAddModal,
    authUserId,
    authLoading,
  ]);

  /** Один раз подставить age signal из даты рождения выбранного ребёнка (не перетирать ручной выбор чипов) */
  useEffect(() => {
    const p = state.quiz.partyForChild;
    if (!p?.birthDateIso || ageOptions.length === 0) return;
    const key = `${p.profileChildId ?? "local"}:${p.birthDateIso}`;
    if (appliedAgeForChildKey.current === key) return;
    appliedAgeForChildKey.current = key;
    applyAgeFromBirthDate(p.birthDateIso, ageOptions, setBasics);
  }, [state.quiz.partyForChild, ageOptions, setBasics]);

  const handleModalDone = useCallback(async () => {
    const trimmed = name.trim();
    if (!birthDate || birthDate.length < 10) {
      toast.error("Укажите дату рождения");
      return;
    }
    const bd = new Date(birthDate + "T12:00:00");
    if (Number.isNaN(bd.getTime())) {
      toast.error("Некорректная дата");
      return;
    }
    const years = ageYearsFromBirthDate(birthDate);
    if (years < 0 || years > 17) {
      toast.error("Возраст для детского праздника: 0–17 лет");
      return;
    }

    const slugs = Array.from(interestPick);

    if (modalMode === "edit") {
      const current = state.quiz.partyForChild;
      if (editingProfileChild) {
        setSavingProfile(true);
        try {
          await persistBirthdayProfileChild(fetch, {
            id: editingProfileChild.id,
            name: trimmed,
            birthDate,
            systemInterests: slugs,
          });
          invalidateProfileChildren();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Ошибка сети");
          return;
        } finally {
          setSavingProfile(false);
        }
      }
      if (!editingProfileChild && !current) return;
      const updatedChild: ApiChild | null = editingProfileChild
        ? {
            ...editingProfileChild,
            name: trimmed || null,
            birthDate: `${birthDate}T00:00:00.000Z`,
            birthPrecision: "DAY",
            systemInterests: slugs.map((interestSlug) => ({ interestSlug })),
          }
        : null;
      const party: PartyForChild = updatedChild
        ? childToParty(updatedChild)
        : {
            ...current!,
            name: trimmed,
            ageLabel: formatYearsRu(years),
            birthDateIso: birthDate,
            interestSlugs: slugs,
          };
      setPartyForChild(party);
      if (updatedChild) {
        setChildren((prev) =>
          prev.map((ch) =>
            ch.id === updatedChild.id ? updatedChild : ch,
          ),
        );
      }
      setModalOpen(false);
      resetModal();
      setModalMode("add");
      toast.success("Данные обновлены");
      return;
    }

    const party: PartyForChild = {
      profileChildId: null,
      name: trimmed,
      ageLabel: formatYearsRu(years),
      birthDateIso: birthDate,
      interestSlugs: slugs,
    };

    setPartyForChild(party);
    setModalOpen(false);
    resetModal();

    if (isLoggedIn) {
      setSavePromptOpen(true);
    } else {
      toast.message("Ребёнок учтён в подборе", {
        description: "Войдите в аккаунт, чтобы сохранить в профиль",
      });
    }
  }, [
    name,
    birthDate,
    interestPick,
    modalMode,
    editingProfileChild,
    state.quiz.partyForChild,
    setPartyForChild,
    resetModal,
    isLoggedIn,
  ]);

  const handleSaveToProfile = useCallback(async () => {
    const p = state.quiz.partyForChild;
    if (!p?.birthDateIso) {
      setSavePromptOpen(false);
      return;
    }
    setSavingProfile(true);
    try {
      const res = await fetch("/api/children", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: p.name,
          birthDate: p.birthDateIso,
          birthPrecision: "DAY",
          systemInterests: p.interestSlugs,
          customInterests: [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.child?.id) {
        invalidateProfileChildren();
        setPartyForChild({
          ...p,
          profileChildId: data.child.id as string,
        });
        setChildren((prev) => {
          if (prev.some((x) => x.id === data.child.id)) return prev;
          return [
            {
              id: data.child.id,
              name: p.name,
              birthDate:
                data.child.birthDate ?? `${p.birthDateIso}T00:00:00.000Z`,
              birthPrecision: "DAY",
              systemInterests: p.interestSlugs.map((interestSlug: string) => ({
                interestSlug,
              })),
            },
            ...prev,
          ];
        });
        toast.success("Сохранили в профиле");
      } else {
        toast.error(
          typeof data.error === "string" ? data.error : "Не удалось сохранить",
        );
      }
    } catch {
      toast.error("Ошибка сети");
    } finally {
      setSavingProfile(false);
      setSavePromptOpen(false);
    }
  }, [state.quiz.partyForChild, setPartyForChild]);

  const handleSkipProfileSave = useCallback(() => {
    setSavePromptOpen(false);
  }, []);

  const loading = loadingChildren || ageLoading;

  const birthDatePickerValue = useMemo(() => {
    if (!birthDate || birthDate.length < 10) return null;
    const d = new Date(`${birthDate}T12:00:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [birthDate]);

  const handleBirthDatePickerChange = useCallback((d: Date | null) => {
    if (!d) {
      setBirthDate("");
      return;
    }
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    setBirthDate(`${y}-${m}-${day}`);
  }, []);


  const selectAdult = useCallback((adult: {userId: string; displayName: string | null; isMe: boolean}) => {
    appliedAgeForChildKey.current = null;
    setPartyForChild({
      profileChildId: null,
      profileAdultId: adult.userId,
      recipientType: "adult",
      name: adult.isMe ? "Я" : (adult.displayName?.trim() || "Взрослый"),
      ageLabel: "Взрослый",
      birthDateIso: "",
      interestSlugs: [],
    });
    setBasics({ ageGroup: null, selectedAgeLabel: null, selectedAgeSignalId: null });
  }, [setPartyForChild, setBasics]);

  const selectFree = useCallback(() => {
    const years = freeAge.trim() === "" ? null : Number(freeAge);
    if (years !== null && (!Number.isInteger(years) || years < 0 || years > 110)) {
      toast.error("Укажите возраст от 0 до 110 лет");
      return;
    }
    // Возраст неизвестного гостя не превращаем в фальшивую дату рождения.
    const birthDateIso = "";
    setPartyForChild({
      profileChildId: null,
      recipientType: "guest",
      statedAgeYears: years,
      name: freeName.trim() || "Гость",
      ageLabel: years == null ? "Возраст не указан" : formatYearsRu(years),
      birthDateIso,
      interestSlugs: [],
    });
    setBasics({ ageGroup: null, selectedAgeLabel: null, selectedAgeSignalId: null });
    setFreeOpen(false);
  }, [freeAge, freeName, setPartyForChild, setBasics]);

  const toggleScenarioInterest = useCallback((slug: string) => {
    const current = state.quiz.partyForChild;
    if (!current) return;
    setPartyForChild({
      ...current,
      interestSlugs: current.interestSlugs.includes(slug)
        ? current.interestSlugs.filter((value) => value !== slug)
        : [...current.interestSlugs, slug],
    });
  }, [state.quiz.partyForChild, setPartyForChild]);

  const showSavedProfileChildren =
    !loadingChildren && isLoggedIn && children.length > 0;

  return (
    <>
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Для кого праздник?
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Выберите члена семьи или укажите другого человека. Интересы можно изменить для этого праздника.
          </p>
        </div>


        {adults.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {adults.map((adult) => {
              const selected = partyForChild?.profileAdultId === adult.userId;
              return (
                <button key={adult.userId} type="button" onClick={() => selectAdult(adult)}
                  aria-pressed={selected}
                  className={cn("rounded-2xl border px-4 py-3 text-left text-sm transition-colors",
                    selected ? "border-[#EF8759] bg-[#FFF7F3]" : "border-zinc-200 hover:bg-zinc-50")}>
                  <span className="font-semibold">{adult.isMe ? "Я" : (adult.displayName || "Взрослый")}</span>
                  <span className="block text-xs text-muted-foreground">Взрослый</span>
                </button>
              );
            })}
          </div>
        )}
        {showSavedProfileChildren && (
          <div className="space-y-2">
            {children.map((c) => (
              <SavedProfileChildCard
                key={c.id}
                child={c}
                selected={isProfileChildRowSelected(partyForChild, c)}
                onSelect={() => handleSelectChild(c)}
                onEdit={() => handleEditChildCard(c)}
              />
            ))}
          </div>
        )}

        {loading ? (
          <div className="h-[4.25rem] rounded-xl bg-muted/50 animate-pulse" />
        ) : partyForChild ? (
          <button
            type="button"
            onClick={() => openAddModal()}
            className={cn(
              "w-full rounded-[20px] border-2 border-dashed border-[#CFC8BF] py-3 text-sm font-semibold",
              "text-muted-foreground hover:text-foreground hover:border-[#EF8759]/50 hover:bg-orange-50/20",
              "transition-colors",
            )}
          >
            + Добавить ребёнка
          </button>
        ) : (
          <button
            type="button"
            onClick={openChildPicker}
            className={cn(
              "w-full rounded-[20px] border-2 border-dashed border-[#CFC8BF] px-4 py-3 text-sm font-semibold text-left",
              "text-muted-foreground hover:text-foreground hover:border-[#EF8759]/50 hover:bg-orange-50/20",
              "transition-colors",
            )}
          >
            + Указать ребёнка
          </button>
        )}

        {guestRecipient ? (
          <button type="button" onClick={openFreeEditor} aria-expanded={freeOpen}
            className="w-full rounded-2xl border border-[#EF8759] bg-[#FFF7F3] px-4 py-3 text-left text-sm">
            <span className="sr-only">Выбрано: </span>
            <span className="font-semibold">{guestRecipient.name}</span>
            <span className="block text-xs text-muted-foreground">
              {guestRecipient.ageLabel} · нажмите, чтобы изменить
            </span>
          </button>
        ) : (
          <button type="button" onClick={openFreeEditor} aria-expanded={freeOpen}
            className="w-full rounded-[20px] border-2 border-dashed border-[#CFC8BF] px-4 py-3 text-sm font-semibold text-left hover:border-[#EF8759]">
            + Другой человек · свободный выбор
          </button>
        )}
        {freeOpen && (
          <div className="space-y-3 rounded-[24px] bg-[#FBF8F4] p-4">
            <label className="block text-sm font-semibold">Имя (необязательно)
              <input value={freeName} onChange={(e) => setFreeName(e.target.value)}
                placeholder="Имя именинника" className="mt-1.5 h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 text-base" />
            </label>
            <label className="block text-sm font-semibold">Возраст на дату праздника (необязательно)
              <input type="number" min={0} max={110} value={freeAge} onChange={(e) => setFreeAge(e.target.value)}
                placeholder="Возраст" className="mt-1.5 h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-4 text-base" />
            </label>
            <button type="button" onClick={selectFree}
              className="h-[46px] rounded-full bg-primary px-6 text-[15px] font-semibold text-white">Выбрать</button>
          </div>
        )}
        {partyForChild && (
          <section className="mt-5 space-y-3" aria-label="Интересы для праздника">
            <div>
              <h3 className="text-sm font-semibold">Интересы именинника</h3>
              <p className="text-xs text-muted-foreground">Из профиля, если заполнены. Изменения действуют только для этого праздника.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {partyForChild.interestSlugs.map((slug) => (
                <button key={slug} type="button" onClick={() => toggleScenarioInterest(slug)}
                  aria-label={`Убрать интерес «${SYSTEM_INTERESTS.find((item) => item.slug === slug)?.label ?? slug}»`}
                  className="rounded-full border border-[#EF8759] bg-orange-50 px-3 py-2 text-xs font-medium">
                  {SYSTEM_INTERESTS.find((item) => item.slug === slug)?.label ?? slug} ×
                </button>
              ))}
              {partyForChild.interestSlugs.length === 0 && (
                <span className="text-xs text-muted-foreground">Пока не выбраны</span>
              )}
            </div>
            <button type="button" onClick={() => setAllInterestsOpen((value) => !value)}
              className="rounded-full border border-zinc-200 px-4 py-2 text-sm font-medium">
              {allInterestsOpen ? "Скрыть интересы" : "Все интересы"}
            </button>
            {allInterestsOpen && (
              <div className="flex flex-wrap gap-2">
                {SYSTEM_INTERESTS.map((interest) => {
                  const selected = partyForChild.interestSlugs.includes(interest.slug);
                  return (
                    <button key={interest.slug} type="button" aria-pressed={selected}
                      onClick={() => toggleScenarioInterest(interest.slug)}
                      className={cn("rounded-full border px-3 py-2 text-xs font-medium",
                        selected ? "border-[#EF8759] bg-orange-50" : "border-zinc-200")}>
                      {interest.label}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {isDesktop ? (
        <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
          <DialogContent
            className="flex max-h-[min(85vh,640px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-md"
            showCloseButton
          >
            <DialogHeader className="space-y-2 border-b border-border/50 px-4 pb-3 pt-4 text-left">
              <DialogTitle className="text-lg">{CHILD_PICKER_TITLE}</DialogTitle>
              <DialogDescription className="text-left text-xs leading-relaxed">
                {CHILD_PICKER_DESCRIPTION}
              </DialogDescription>
            </DialogHeader>
            <ChildPickerPanelSections
              variant="dialog"
              loadingChildren={loadingChildren}
              isLoggedIn={isLoggedIn}
              profileChildren={children}
              partyForChild={partyForChild}
              loginHref={loginHref}
              onPickRow={handlePickChildRow}
              onClearSelection={handleClearFromPicker}
              onEdit={handleEditFromPicker}
              onAdd={handleAddFromPicker}
            />
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open={pickerOpen} onOpenChange={setPickerOpen}>
          <SheetContent
            side="bottom"
            className="flex max-h-[min(85vh,640px)] flex-col gap-0 rounded-t-2xl p-0"
          >
            <SheetHeader className="space-y-2 border-b border-border/50 px-4 pb-3 pt-4 text-left">
              <SheetTitle className="text-lg">{CHILD_PICKER_TITLE}</SheetTitle>
              <SheetDescription className="text-left text-xs leading-relaxed">
                {CHILD_PICKER_DESCRIPTION}
              </SheetDescription>
            </SheetHeader>
            <ChildPickerPanelSections
              variant="sheet"
              loadingChildren={loadingChildren}
              isLoggedIn={isLoggedIn}
              profileChildren={children}
              partyForChild={partyForChild}
              loginHref={loginHref}
              onPickRow={handlePickChildRow}
              onClearSelection={handleClearFromPicker}
              onEdit={handleEditFromPicker}
              onAdd={handleAddFromPicker}
            />
          </SheetContent>
        </Sheet>
      )}

      <AlertDialog open={savePromptOpen} onOpenChange={setSavePromptOpen}>
        <AlertDialogContent className="w-[min(100%,calc(100vw-2rem))] max-w-md overflow-x-hidden sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Сохранить этого ребёнка в ваш профиль?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Так в следующий раз не придётся заполнять заново
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex w-full flex-col gap-2 sm:flex-col">
            <AlertDialogCancel
              type="button"
              className="w-full min-w-0 whitespace-normal text-center"
              onClick={handleSkipProfileSave}
            >
              Продолжить без сохранения
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              className="w-full min-w-0 whitespace-normal text-center bg-[#EF8759] text-white hover:bg-[#e07848]"
              disabled={savingProfile}
              onClick={(e) => {
                e.preventDefault();
                void handleSaveToProfile();
              }}
            >
              {savingProfile ? "…" : "Сохранить и продолжить"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) {
            resetModal();
            setModalMode("add");
            setAddModalLead("default");
          }
        }}
      >
        <DialogContent
          className="sm:max-w-md max-h-[90vh] overflow-y-auto"
          showCloseButton
        >
          <DialogHeader>
            <DialogTitle>
              {modalMode === "edit"
                ? "Редактировать ребёнка"
                : "Добавить ребёнка"}
            </DialogTitle>
            <DialogDescription>
              {modalMode === "edit"
                ? "Изменения сразу учтём в подборе."
                : addModalLead === "postLogin"
                  ? "Добавьте ребёнка, чтобы мы подобрали праздник"
                  : "Данные сразу учтём в подборе. Сохранение в профиль — по желанию, после ввода."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <label
                htmlFor="party-child-name"
                className="text-xs font-medium text-muted-foreground"
              >
                Имя ребёнка
              </label>
              <input
                id="party-child-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например, Маша"
                autoComplete="given-name"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#EF8759]/30"
              />
            </div>
            <div className="space-y-1.5">
              <span
                id="party-child-bd-label"
                className="block text-xs font-medium text-muted-foreground"
              >
                Дата рождения
              </span>
              <div
                className="rounded-lg border border-border bg-background p-2 sm:p-3"
                aria-labelledby="party-child-bd-label"
              >
                <DatePicker
                  key={birthDate || "birth-empty"}
                  value={birthDatePickerValue}
                  onDateChange={handleBirthDatePickerChange}
                  disablePast={false}
                  placeholder="Выберите дату рождения"
                  showAge
                  className="w-full [&_.bg-white]:bg-transparent"
                />
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-xs font-medium text-muted-foreground">
                Интересы
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SYSTEM_INTERESTS.map((it) => {
                  const on = interestPick.has(it.slug);
                  return (
                    <button
                      key={it.slug}
                      type="button"
                      onClick={() => toggleInterest(it.slug)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                        on
                          ? "border-[#EF8759] bg-orange-50 text-[#c45a30]"
                          : "border-border bg-white text-muted-foreground hover:border-[#EF8759]/40",
                      )}
                    >
                      {it.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0 flex-col sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                resetModal();
                setModalMode("add");
              }}
              className="text-sm text-muted-foreground hover:text-foreground px-3 py-2 order-2 sm:order-1"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleModalDone}
              className={cn(
                "order-1 sm:order-2 rounded-lg bg-[#EF8759] text-white px-5 py-2.5 text-sm font-semibold",
                "hover:bg-[#e07848] disabled:opacity-50",
              )}
            >
              Готово
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PartyForChildSection(props: PartyForChildSectionProps) {
  return (
    <Suspense
      fallback={
        <div className="h-14 rounded-xl bg-muted/50 animate-pulse" />
      }
    >
      <PartyForChildSectionInner {...props} />
    </Suspense>
  );
}
