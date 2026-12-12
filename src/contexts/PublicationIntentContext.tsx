"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Intent } from "@/lib/intent";

type PublicationIntentContextValue = {
  intent: Intent | null;
  eventDetailPath: string | null;
  setEventDetailPath: (path: string | null) => void;
  setPublicationIntent: (intent: Intent | null) => void;
  /** Действие «сохранить» страницы публикации: мобильный хедер показывает вместо 🔔/👤 «поделиться» и «сохранить». */
  saveAction: HeaderSaveAction | null;
  setSaveAction: (action: HeaderSaveAction | null) => void;
};

export type HeaderSaveAction = {
  saved: boolean;
  onSave: () => void;
  shareTitle: string;
  /** Слово в заголовке модалки шеринга: «местом», «предложением»… По умолчанию «событием». */
  entityNoun?: string;
};

const PublicationIntentContext =
  createContext<PublicationIntentContextValue | null>(null);

export function PublicationIntentProvider({ children }: { children: ReactNode }) {
  const [intent, setPublicationIntent] = useState<Intent | null>(null);
  const [eventDetailPath, setEventDetailPath] = useState<string | null>(null);
  const [saveAction, setSaveAction] = useState<HeaderSaveAction | null>(null);
  const value = useMemo(
    () => ({ intent, setPublicationIntent, saveAction, setSaveAction, eventDetailPath, setEventDetailPath }),
    [intent, saveAction, eventDetailPath],
  );
  return (
    <PublicationIntentContext.Provider value={value}>
      {children}
    </PublicationIntentContext.Provider>
  );
}

/** Registers a resolved event detail when a landing shares its URL shape. */
export function EventDetailRouteMarker({ path }: { path: string }) {
  const setPath = useContext(PublicationIntentContext)?.setEventDetailPath;
  useLayoutEffect(() => {
    setPath?.(path);
    return () => setPath?.(null);
  }, [path, setPath]);
  return null;
}

export function useResolvedEventDetail(pathname: string | null): boolean {
  const path = useContext(PublicationIntentContext)?.eventDetailPath;
  return Boolean(path && path === pathname);
}

export function usePublicationIntent(): Intent | null {
  return useContext(PublicationIntentContext)?.intent ?? null;
}

export function useSetPublicationIntent() {
  const ctx = useContext(PublicationIntentContext);
  return useCallback(
    (intent: Intent | null) => {
      ctx?.setPublicationIntent(intent);
    },
    [ctx],
  );
}

export function useHeaderSaveAction(): HeaderSaveAction | null {
  return useContext(PublicationIntentContext)?.saveAction ?? null;
}

/** Страница публикации регистрирует «сохранить» для мобильного хедера; на unmount сбрасывает. */
export function useRegisterHeaderSaveAction(
  saved: boolean,
  onSave: () => void,
  shareTitle: string,
  options: { entityNoun?: string; enabled?: boolean } = {},
) {
  const { entityNoun, enabled = true } = options;
  const setSaveAction = useContext(PublicationIntentContext)?.setSaveAction;
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  });
  useEffect(() => {
    if (!setSaveAction || !enabled) return;
    setSaveAction({ saved, shareTitle, entityNoun, onSave: () => onSaveRef.current() });
    return () => setSaveAction(null);
  }, [saved, shareTitle, entityNoun, enabled, setSaveAction]);
}
