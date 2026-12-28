"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Container } from "@/components/ui/Container";
import {
  ArrowLeft,
  Share2,
  CalendarPlus,
  MapPin,
  Users,
  Wallet,
  Clock,
  Navigation,
  Footprints,
  Car,
  Maximize2,
  X,
  ChevronLeft,
  ChevronRight,
  Edit,
  CheckCircle2,
} from "lucide-react";
import { useBackLink } from "@/components/ui/back-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PublicRouteCardModel } from "@/components/routes/types";
import { ShareSheet } from "@/components/routes/ShareSheet";
import { useRegisterHeaderSaveAction } from "@/contexts/PublicationIntentContext";
import { SaveActivityFlowAdaptive } from "@/components/activity/SaveActivityFlowAdaptive";
import type { SaveToPlanResult } from "@/components/activity/SaveToPlanModal";
import { toast } from "@/lib/toast";
import { RouteMapHero } from "@/components/routes/RouteMapHero";
import { hasEnoughValidRoutePoints } from "@/lib/routes/validRoutePoints";
import { RouteRatingBlock } from "@/components/routes/RouteRatingBlock";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { format, parseISO } from "date-fns";
import { ru } from "date-fns/locale";

type Props = { route: PublicRouteCardModel; canEdit: boolean };

function buildGoogleMapsUrl(stops: PublicRouteCardModel["stops"]): string {
  const withCoords = stops.filter((s) => s.lat != null && s.lng != null);
  if (withCoords.length === 0) {
    const q = stops.map((s) => encodeURIComponent(s.address)).join("/");
    return `https://www.google.com/maps/dir/${q}`;
  }
  return `https://www.google.com/maps/dir/${withCoords.map((s) => `${s.lat},${s.lng}`).join("/")}`;
}

function estimateDuration(
  stopsCount: number,
  travelMode: "walk" | "car",
  distance: number,
): string {
  if (travelMode === "car") {
    // Средняя скорость в городе 30 км/ч
    const hours = distance / 30;
    const minutes = Math.round(hours * 60);
    if (minutes < 60) return `~${minutes} мин`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `~${h} ч ${m} мин` : `~${h} ч`;
  }
  // Пешком
  const hours = Math.round((stopsCount * 45) / 60);
  return hours <= 1 ? "~1 час" : `~${hours} часа`;
}

function calculateDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371; // Radius of Earth in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function calculateRouteStats(
  stops: PublicRouteCardModel["stops"],
  travelMode: "walk" | "car",
) {
  let totalDistance = 0;
  const stopsWithCoords = stops.filter((s) => s.lat != null && s.lng != null);

  for (let i = 0; i < stopsWithCoords.length - 1; i++) {
    const current = stopsWithCoords[i]!;
    const next = stopsWithCoords[i + 1]!;
    totalDistance += calculateDistance(
      current.lat!,
      current.lng!,
      next.lat!,
      next.lng!,
    );
  }

  const steps = travelMode === "walk" ? Math.round(totalDistance * 1400) : 0;
  const calories = travelMode === "walk" ? Math.round(totalDistance * 60) : 0;

  return {
    distance: totalDistance,
    steps,
    calories,
  };
}
// ─── Photo Gallery Modal ──────────────────────────────────────────────────────

function PhotoGalleryModal({
  photos,
  initialIndex = 0,
  onClose,
}: {
  photos: string[];
  initialIndex?: number;
  onClose: () => void;
}) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  const goToPrevious = () => {
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : photos.length - 1));
  };

  const goToNext = () => {
    setCurrentIndex((prev) => (prev < photos.length - 1 ? prev + 1 : 0));
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center">
      <button
        onClick={onClose}
        className="absolute top-4 right-4 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
      >
        <X className="w-6 h-6" />
      </button>

      {photos.length > 1 && (
        <>
          <button
            onClick={goToPrevious}
            className="absolute left-4 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            onClick={goToNext}
            className="absolute right-4 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      <div className="w-full h-full flex items-center justify-center p-4">
        <img
          src={photos[currentIndex]}
          alt={`Фото ${currentIndex + 1} из ${photos.length}`}
          className="max-w-full max-h-full object-contain"
        />
      </div>

      {photos.length > 1 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
          {photos.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setCurrentIndex(idx)}
              className={cn(
                "w-2 h-2 rounded-full transition-all",
                idx === currentIndex ? "bg-white w-6" : "bg-white/50",
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Stop Card ────────────────────────────────────────────────────────────────

function StopCard({
  stop,
  index,
  isLast,
  onPhotoClick,
}: {
  stop: PublicRouteCardModel["stops"][number];
  index: number;
  isLast: boolean;
  onPhotoClick?: (photos: string[], photoIndex: number) => void;
}) {
  // Use photos array if available, otherwise convert single photoUrl for backward compatibility
  const photos =
    stop.photos && stop.photos.length > 0
      ? stop.photos
      : stop.photoUrl
        ? [stop.photoUrl]
        : [];
  const showGallery = photos.length > 0;
  const displayPhotos = photos.slice(0, 3);
  const remainingCount = photos.length - 3;
  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center shrink-0 pt-1">
        <div className="w-8 h-8 rounded-full bg-neutral-900 text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-sm">
          {index + 1}
        </div>
        {!isLast && (
          <div className="w-px flex-1 bg-neutral-200 mt-2 min-h-[2.5rem]" />
        )}
      </div>
      <div className={cn("flex-1", !isLast && "pb-6")}>
        <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-neutral-100/80">
          {showGallery && (
            <div className="grid grid-cols-3 gap-1">
              {displayPhotos.map((photo, photoIdx) => (
                <div
                  key={photoIdx}
                  className={cn(
                    "aspect-square overflow-hidden relative cursor-pointer group",
                    photoIdx === 0 &&
                      displayPhotos.length === 1 &&
                      "col-span-3 aspect-[4/3]",
                  )}
                  onClick={() => onPhotoClick?.(photos, photoIdx)}
                >
                  <img
                    src={photo}
                    alt={`${stop.title ?? stop.address} - фото ${photoIdx + 1}`}
                    className="w-full h-full object-cover transition-transform group-hover:scale-105"
                  />
                  {photoIdx === 2 && remainingCount > 0 && (
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                      <span className="text-white text-lg font-bold">
                        +{remainingCount}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="p-4 space-y-3">
            <div>
              <p className="font-semibold text-neutral-900 leading-snug">
                {stop.title ?? stop.address}
              </p>
              {stop.title && stop.address && (
                <p className="flex items-center gap-1 text-sm text-neutral-400 mt-0.5" style={{ fontFamily: "var(--font-sans)" }}>
                  <MapPin className="w-3 h-3 shrink-0" />
                  {stop.address}
                </p>
              )}
            </div>
            {stop.note && (
              <div className="bg-neutral-50 rounded-xl px-3.5 py-3">
                <p className="text-sm text-neutral-700 leading-relaxed">
                  {stop.note}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function RouteDetailClient({ route, canEdit }: Props) {
  const goBack = useBackLink();
  const [shareOpen, setShareOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [inPlan, setInPlan] = useState(false);
  const [travelMode, setTravelMode] = useState<"walk" | "car">("walk");
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryPhotos, setGalleryPhotos] = useState<string[]>([]);
  const [galleryInitialIndex, setGalleryInitialIndex] = useState(0);
  const [stickyBarVisible, setStickyBarVisible] = useState(false);
  const actionBlockRef = useRef<HTMLDivElement>(null);
  const stickyBarRef = useRef<HTMLDivElement>(null);
  const { isAuthenticated } = useAuthMe();
  useRegisterHeaderSaveAction(inPlan, () => !inPlan && setPlanOpen(true), route.title, { entityNoun: "маршрутом" });

  // Снимаем фокус при скрытии sticky bar
  useEffect(() => {
    if (stickyBarVisible) return;
    const el = stickyBarRef.current;
    if (!el) return;
    if (el.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [stickyBarVisible]);

  // IntersectionObserver: sticky top bar появляется когда action block ушёл из viewport
  useEffect(() => {
    const el = actionBlockRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setStickyBarVisible(!(entry?.isIntersecting ?? true)),
      { threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handlePhotoClick = (photos: string[], initialIndex: number) => {
    setGalleryPhotos(photos);
    setGalleryInitialIndex(initialIndex);
    setGalleryOpen(true);
  };

  const handlePersist = async (result: SaveToPlanResult) => {
    if (result.action === "cancel") return;
    if (result.action === "plan") {
      const res = await fetch("/api/save/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeId: route.id,
          planRouteSlug: route.slug,
          date: result.dateISO,
          title: route.title,
          coverImageUrl: route.coverImageUrl,
        }),
      });
      if (!res.ok) throw new Error("plan_save_failed");
      setInPlan(true);
      toast.success("Маршрут добавлен в план");
    } else if (result.action === "ideas") {
      const res = await fetch("/api/ideas/routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routeId: route.id, routeSlug: route.slug }),
      });
      if (!res.ok) throw new Error("idea_save_failed");
      toast.success("Маршрут сохранён в идеи");
    }
  };

  const mapsUrl = buildGoogleMapsUrl(route.stops);
  const routeStats = calculateRouteStats(route.stops, travelMode);
  // ROUTE_MAP_WITHOUT_VALID_COORDINATES guard: only render the map/polyline
  // when at least 2 distinct, valid, server-stored coordinate points exist.
  // Deliberately does not count RouteMapHero's own client-side geocode
  // fallback — that's not a "doказанный" (proven) coordinate source.
  const showMap = hasEnoughValidRoutePoints(route.stops);
  const duration = estimateDuration(
    route.stopsCount,
    travelMode,
    routeStats.distance,
  );

  const minAge =
    route.ageTags.length > 0
      ? Math.min(
          ...route.ageTags.map((tag) => parseInt(tag.split("-")[0] ?? "0", 10)),
        )
      : null;
  const ageLabel = minAge !== null ? `${minAge}+` : null;

  return (
    <>
      {/* ── Sticky top action bar (появляется после скролла) ── */}
      <div
        ref={stickyBarRef}
        // inert блокирует фокус и AT для скрытого бара (замена aria-hidden для интерактивных контейнеров)
        inert={!stickyBarVisible}
        className={cn(
          "fixed top-0 left-0 right-0 z-40 transition-[opacity,transform] duration-200",
          stickyBarVisible
            ? "opacity-100 translate-y-0 pointer-events-auto"
            : "opacity-0 -translate-y-2 pointer-events-none",
        )}
      >
        <div className="bg-white/95 backdrop-blur-md border-b border-neutral-200 shadow-sm">
          <div className="mx-auto w-full max-w-2xl px-4 sm:px-6">
            <div className="flex items-center gap-3 min-h-14 py-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-neutral-900 truncate leading-tight">
                  Маршрут «{route.title}»
                </p>
                {routeStats.distance > 0 && (
                  <div className="flex items-center gap-2 mt-0.5">
                    {travelMode === "walk" ? (
                      <>
                        <span className="text-xs text-neutral-500" style={{ fontFamily: "var(--font-sans)" }}>🔥 {routeStats.calories} ккал</span>
                        <span className="text-xs text-neutral-300">·</span>
                        <span className="text-xs text-neutral-500" style={{ fontFamily: "var(--font-sans)" }}>👣 {routeStats.steps.toLocaleString("ru-RU")} шагов</span>
                      </>
                    ) : (
                      <span className="text-xs text-neutral-500">🚗 {routeStats.distance.toFixed(1)} км</span>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {/* Compact plan button */}
                <button
                  onClick={() => !inPlan && setPlanOpen(true)}
                  className={cn(
                    "flex items-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold transition-colors",
                    inPlan
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default"
                      : "bg-neutral-900 text-white hover:bg-neutral-700",
                  )}
                >
                  {inPlan ? (
                    <><CheckCircle2 className="w-3.5 h-3.5" />В плане</>
                  ) : (
                    <><CalendarPlus className="w-3.5 h-3.5" />В план</>
                  )}
                </button>
                {/* Compact share button */}
                <button
                  onClick={() => setShareOpen(true)}
                  className="flex items-center justify-center h-9 w-9 rounded-xl border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 transition-colors"
                  aria-label="Поделиться"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-screen bg-[#F8F8F7]">
        {/* Back nav — НЕ sticky, уходит вверх при скролле */}
        <div className="hidden border-b border-neutral-100 bg-[#F8F8F7] md:block">
          <Container className="max-w-2xl">
            <div className="flex items-center justify-between h-12 pt-[20px]">
              <Link
                href="/routes"
                onClick={goBack}
                className="hidden items-center gap-1.5 text-sm font-medium text-neutral-600 transition-colors hover:text-neutral-900 md:inline-flex"
              >
                <ArrowLeft className="w-4 h-4" />
                Назад
              </Link>
              <div className="flex items-center gap-2">
                {route.isEditorial && (
                  <span className="flex items-center px-2.5 py-1 rounded-full bg-[#fdf4ee] text-xs font-medium text-neutral-500">
                    от mamaGo
                  </span>
                )}
                {canEdit && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 transition-colors text-sm font-medium">
                        <Edit className="w-3.5 h-3.5" />
                        Редактировать
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem asChild>
                        <Link href={`/routes/${route.slug}/edit?step=1`} className="cursor-pointer">Основная информация</Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href={`/routes/${route.slug}/edit?step=2`} className="cursor-pointer">Точки маршрута</Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href={`/routes/${route.slug}/edit?step=3`} className="cursor-pointer">Просмотр и публикация</Link>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
          </Container>
        </div>

        <Container className="max-w-2xl pt-6 space-y-5">
          {/* Hero map */}
          <div
            className={cn(
              "relative overflow-hidden bg-neutral-100 shadow-sm",
              mapFullscreen
                ? "fixed inset-0 z-50 rounded-none"
                : "rounded-2xl aspect-[16/13.5] md:aspect-video",
            )}
          >
            {showMap ? (
              <>
                <RouteMapHero
                  stops={route.stops}
                  fallbackImageUrl={route.coverImageUrl}
                  className="absolute inset-0 w-full h-full"
                  travelMode={travelMode}
                />

                {/* Travel mode toggle — top left */}
                <div className="absolute top-3 left-3 flex items-center gap-1 bg-white/90 backdrop-blur-sm rounded-xl p-1 shadow-md border border-white/60">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setTravelMode("walk"); }}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                      travelMode === "walk"
                        ? "bg-neutral-900 text-white shadow-sm"
                        : "text-neutral-500 hover:text-neutral-800",
                    )}
                  >
                    <Footprints className="w-3.5 h-3.5" />
                    <span style={{ fontFamily: "var(--font-sans)" }} className="uppercase">Пешком</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setTravelMode("car"); }}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                      travelMode === "car"
                        ? "bg-neutral-900 text-white shadow-sm"
                        : "text-neutral-500 hover:text-neutral-800",
                    )}
                  >
                    <Car className="w-3.5 h-3.5" />
                    <span style={{ fontFamily: "var(--font-sans)" }} className="uppercase">На авто</span>
                  </button>
                </div>

                {/* Fullscreen toggle — top right */}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setMapFullscreen((v) => !v); }}
                  className="absolute top-3 right-3 flex items-center justify-center w-8 h-8 rounded-xl bg-white/90 backdrop-blur-sm shadow-md border border-white/60 text-neutral-600 hover:text-neutral-900 transition-colors"
                  aria-label={mapFullscreen ? "Свернуть карту" : "Развернуть карту"}
                >
                  {mapFullscreen ? <X className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </>
            ) : (
              // ROUTE_MAP_WITHOUT_VALID_COORDINATES guard: fewer than 2 valid
              // stored coordinate points — never render a fabricated-looking
              // polyline. Neutral empty state; main Route content (title,
              // stats, stop list) stays fully accessible below.
              <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 text-center px-6">
                <p className="text-sm text-neutral-500">Карта маршрута пока недоступна</p>
              </div>
            )}

            {/* Overlay title card */}
            <div className="absolute bottom-0 left-0 right-0 p-3">
              <div className="bg-white/95 backdrop-blur-md rounded-2xl px-4 py-3 shadow-lg border border-white/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h1 className="text-base font-bold text-neutral-900 leading-snug">
                    Маршрут «{route.title}»
                  </h1>
                  {routeStats.distance > 0 && (
                    <div className="flex items-center gap-3 mt-1.5">
                      {travelMode === "walk" ? (
                        <>
                          <span className="text-xs text-neutral-600 font-medium" style={{ fontFamily: "var(--font-sans)" }}>🔥 {routeStats.calories} ккал</span>
                          <span className="text-xs text-neutral-400">·</span>
                          <span className="text-xs text-neutral-600 font-medium" style={{ fontFamily: "var(--font-sans)" }}>👣 {routeStats.steps.toLocaleString("ru-RU")} шагов</span>
                        </>
                      ) : (
                        <span className="text-xs text-neutral-600 font-medium">🚗 {routeStats.distance.toFixed(1)} км</span>
                      )}
                    </div>
                  )}
                </div>
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full sm:w-auto h-10 px-3 rounded-xl border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 transition-colors flex items-center justify-center gap-1.5 text-sm font-medium"
                >
                  <Navigation className="w-4 h-4" />
                  Google Maps
                </a>
              </div>
            </div>
          </div>

          {/* Summary stats */}
          <div className="px-4 py-3">
            <div className="flex items-center gap-2 flex-wrap">
              {ageLabel && (
                <>
                  <div className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                    <span className="text-xs font-medium text-neutral-700" style={{ fontFamily: "var(--font-sans)" }}>{ageLabel}</span>
                  </div>
                  <span className="text-neutral-300">|</span>
                </>
              )}
              <div className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#EF8759] shrink-0" />
                <span className="text-xs font-medium text-neutral-700" style={{ fontFamily: "var(--font-sans)" }}>{route.stopsCount} точки</span>
              </div>
              <span className="text-neutral-300">|</span>
              <div className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span className="text-xs font-medium text-neutral-700" style={{ fontFamily: "var(--font-sans)" }}>{duration}</span>
              </div>
              <span className="text-neutral-300">|</span>
              <div className="flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="text-xs font-medium text-neutral-700" style={{ fontFamily: "var(--font-sans)" }}>{route.budgetLabel}</span>
              </div>
            </div>
          </div>

          {/* ── Основной action block в контенте (наблюдаем через IntersectionObserver) ── */}
          <div ref={actionBlockRef} className="flex gap-2">
            <button
              onClick={() => !inPlan && setPlanOpen(true)}
              className={cn(
                "flex-1 flex items-center justify-center gap-2 h-12 rounded-xl text-sm font-semibold transition-colors",
                inPlan
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default"
                  : "bg-neutral-900 text-white hover:bg-neutral-700",
              )}
            >
              {inPlan ? (
                <><CheckCircle2 className="w-4 h-4" />В плане</>
              ) : (
                <><CalendarPlus className="w-4 h-4" />Добавить в план</>
              )}
            </button>
            <button
              onClick={() => setShareOpen(true)}
              className="h-12 px-4 rounded-xl border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 transition-colors flex items-center gap-2 text-sm font-medium"
            >
              <Share2 className="w-4 h-4" />
              Поделиться
            </button>
          </div>

          {/* Author block */}
          <div className="flex items-center gap-3">
            <div className="shrink-0 h-10 w-10 rounded-full overflow-hidden bg-neutral-200 flex items-center justify-center">
              {route.authorAvatar ? (
                <img src={route.authorAvatar} alt={route.authorName ?? "mamaGo"} className="h-full w-full object-cover" />
              ) : (
                <span className="text-sm font-bold text-neutral-500">
                  {route.isEditorial ? "M" : (route.authorName?.[0] ?? "?")}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-neutral-900 leading-tight">
                {route.isEditorial ? "mamaGo" : (route.authorName ?? "Автор")}
              </p>
              {(route.updatedAt || route.createdAt) && (
                <p className="text-xs text-neutral-400 mt-0.5" style={{ fontFamily: "var(--font-sans)" }}>
                  {route.updatedAt ? "Обновлено" : "Создано"}{" "}
                  {format(parseISO(route.updatedAt || route.createdAt!), "d MMMM yyyy", { locale: ru })}
                </p>
              )}
            </div>
          </div>

          {/* Timeline stops */}
          <div>
            <p className="text-xs font-semibold text-neutral-400 uppercase tracking-widest mb-5">
              Маршрут
            </p>
            {route.stops.map((stop, i) => (
              <StopCard
                key={stop.id}
                stop={stop}
                index={i}
                isLast={i === route.stops.length - 1}
                onPhotoClick={handlePhotoClick}
              />
            ))}
          </div>

          {/* Rating block */}
          <div className="mt-6">
            <RouteRatingBlock routeId={route.id} />
          </div>
        </Container>
      </div>

      <ShareSheet open={shareOpen} onOpenChange={setShareOpen} route={route} />
      <SaveActivityFlowAdaptive
        open={planOpen}
        onOpenChange={setPlanOpen}
        isAuthenticated={isAuthenticated}
        collectionTarget={{ routeId: route.id }}
        scenario={{ kind: "quickdate", title: route.title }}
        onPersist={handlePersist}
      />
      {galleryOpen && (
        <PhotoGalleryModal
          photos={galleryPhotos}
          initialIndex={galleryInitialIndex}
          onClose={() => setGalleryOpen(false)}
        />
      )}
    </>
  );
}
