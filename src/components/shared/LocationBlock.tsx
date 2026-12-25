"use client";

import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
import { CopyIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { resolveLocationMapUrl } from "@/lib/maps/locationMapUrl";
import { LocationMetaList } from "@/components/shared/LocationMetaList";

/** Строит HTML-страницу для srcDoc-iframe: OpenStreetMap + кастомный pulsing-пин */
function buildMapHtml(lat: number, lng: number): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"><\/script>
<style>
  html,body,#map{height:100%;margin:0;padding:0;background:#f0ede8}
  .leaflet-control-attribution{font-size:9px;opacity:.7}
  .pin-wrap{position:relative;width:48px;height:48px;display:flex;align-items:center;justify-content:center}
  .pin-ring{
    position:absolute;inset:0;border-radius:50%;
    background:rgba(232,106,58,0.18);
    animation:pulse-ring 2s ease-out infinite;
  }
  .pin-ring2{
    position:absolute;inset:8px;border-radius:50%;
    background:rgba(232,106,58,0.28);
    animation:pulse-ring 2s ease-out infinite 0.4s;
  }
  .pin-dot{
    width:16px;height:16px;border-radius:50%;
    background:#E86A3A;
    box-shadow:0 0 0 3px #fff,0 2px 10px rgba(232,106,58,0.55);
    position:relative;z-index:1;
  }
  @keyframes pulse-ring{
    0%{transform:scale(0.7);opacity:0.9}
    70%{transform:scale(1.4);opacity:0}
    100%{transform:scale(1.4);opacity:0}
  }
</style>
</head>
<body>
<div id="map"></div>
<script>
  const map = L.map('map',{zoomControl:true,scrollWheelZoom:false,attributionControl:true})
    .setView([${lat},${lng}],15);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
  const html='<div class="pin-wrap"><div class="pin-ring"></div><div class="pin-ring2"></div><div class="pin-dot"></div></div>';
  const icon=L.divIcon({html,className:'',iconSize:[48,48],iconAnchor:[24,24]});
  L.marker([${lat},${lng}],{icon}).addTo(map);
<\/script>
</body>
</html>`;
}

export interface LocationBlockProps {
  /** Название места — крупный заголовок */
  name: string;
  /** URL логотипа места */
  logoUrl?: string;
  /** Курсивная подпись оранжевым цветом (landmark / tagline) */
  tagline?: string;
  /** Адрес строкой */
  address?: string;
  /** Район */
  district?: string;
  /** Метро (без префикса «ст. м.» — добавляется автоматически) */
  metro?: string;
  /** Дополнительные чипы */
  tags?: string[];
  /** Координаты для OSM-карты */
  lat?: number;
  lng?: number;
  /** Статичная картинка карты (fallback если нет координат). Legacy navigation URLs are handled safely. */
  mapUrl?: string;
  /** Прямой URL для маршрута (если не задан — генерируется из координат / адреса) */
  routeUrl?: string;
  /** Ссылка «Подробнее о месте» */
  placeHref?: string;
  /** Лейбл секции. По умолчанию «Где проходит» */
  kicker?: string;
  className?: string;
}

/** One rule for the «Маршрут» link, shared with compact venue rows. */
export function resolveRouteHref({ routeUrl, mapUrl, lat, lng, address }: Pick<LocationBlockProps, "routeUrl" | "mapUrl" | "lat" | "lng" | "address">): string | undefined {
  return (
    routeUrl ??
    resolveLocationMapUrl(mapUrl).navigationUrl ??
    (typeof lat === "number" && typeof lng === "number"
      ? `https://www.google.com/maps?q=${lat},${lng}`
      : address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
      : undefined)
  );
}

/** Карта места: живая по координатам, иначе сохранённая картинка; без данных ничего не рисует. */
export function LocationMap({ name, lat, lng, mapUrl, className }: Pick<LocationBlockProps, "name" | "lat" | "lng" | "mapUrl" | "className">) {
  const mapDoc = typeof lat === "number" && typeof lng === "number" ? buildMapHtml(lat, lng) : null;
  const { mapImageUrl } = resolveLocationMapUrl(mapUrl);
  if (!mapDoc && !mapImageUrl) return null;
  return (
    <div className={cn("relative overflow-hidden", className)}>
      {mapDoc ? (
        <iframe
          srcDoc={mapDoc}
          loading="lazy"
          className="absolute inset-0 h-full w-full border-0"
          title={`Карта: ${name}`}
        />
      ) : mapImageUrl ? (
        <img
          src={mapImageUrl}
          loading="lazy"
          alt={`Карта: ${name}`}
          className="h-full w-full object-cover"
        />
      ) : null}
    </div>
  );
}

export function LocationBlock({
  name,
  logoUrl,
  tagline,
  address,
  district,
  metro,
  tags = [],
  lat,
  lng,
  mapUrl,
  routeUrl,
  placeHref,
  kicker = "Где проходит",
  className,
}: LocationBlockProps) {
  const hasCoords = typeof lat === "number" && typeof lng === "number";
  const coordsLabel = hasCoords
    ? `${lat!.toFixed(4)}° N, ${lng!.toFixed(4)}° E`
    : null;
  const coordsClipboard = hasCoords ? `${lat}, ${lng}` : null;
  const { mapImageUrl } = resolveLocationMapUrl(mapUrl);

  const copyCoords = async () => {
    if (!coordsClipboard) return;

    const copyWithFallback = () => {
      const textArea = document.createElement("textarea");
      textArea.value = coordsClipboard;
      textArea.setAttribute("readonly", "");
      textArea.style.position = "fixed";
      textArea.style.opacity = "0";
      document.body.appendChild(textArea);
      textArea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textArea);
      return copied;
    };

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(coordsClipboard);
      } else if (!copyWithFallback()) {
        throw new Error("clipboard unavailable");
      }
      toast.success("Координаты скопированы");
    } catch {
      if (copyWithFallback()) {
        toast.success("Координаты скопированы");
      } else {
        toast.error("Не удалось скопировать координаты");
      }
    }
  };

  const mapsHref = resolveRouteHref({ routeUrl, mapUrl, lat, lng, address });

  const hasMap = hasCoords || mapImageUrl;

  return (
    <section className={cn("py-14 md:py-16", className)}>
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        {/* Kicker — линия на всю ширину блока */}
        <div className="mb-5 flex items-center gap-3.5">
          <span
            className="text-[10px] font-medium uppercase tracking-[0.14em] text-[rgba(20,18,16,0.55)]"
            style={{ fontFamily: "Menlo, monospace" }}
          >
            {kicker}
          </span>
          <span className="h-px flex-1 bg-[rgba(20,18,16,0.10)]" />
        </div>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">

          {/* ── Left: text ── */}
          <div className="flex flex-col">
            {/* Logo + Headline */}
            <div className="mb-5 flex items-center gap-4 leading-[1.1]">
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 99,
                  overflow: "hidden",
                  flexShrink: 0,
                  background: "#E86A3A",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={name}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <span
                    style={{
                      fontFamily: "var(--font-sans)",
                      fontStyle: "italic",
                      fontWeight: 400,
                      fontSize: 20,
                      color: "#fff",
                    }}
                  >
                    {name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("")}
                  </span>
                )}
              </div>
              <div>
              <h2 style={{ fontFamily: "var(--font-sans)", fontSize: 30, fontWeight: 400, letterSpacing: "-0.02em", color: "#141210" }}>
                {name}
              </h2>
              {tagline && (
                <p style={{ fontFamily: "var(--font-sans)", fontSize: 32, fontWeight: 400, letterSpacing: "-0.02em", color: "#141210" }}>
                  {tagline}
                </p>
              )}
              </div>
            </div>

            {/* Address + coordinates */}
            {address && (
              <p
                className={cn(
                  "text-[14px] leading-[1.65] text-[rgba(20,18,16,0.55)]",
                  hasCoords ? "mb-0" : "mb-5",
                )}
              >
                {publicAddress(address)}
              </p>
            )}
            {coordsLabel && coordsClipboard && (
              <button
                type="button"
                onClick={copyCoords}
                className="mb-5 mt-4 inline-flex w-fit max-w-full items-center gap-2 rounded-md font-mono text-[10px] text-[rgba(20,18,16,0.55)] transition-colors hover:text-[#141210]"
                aria-label="Скопировать координаты"
              >
                <span>{coordsLabel}</span>
                <CopyIcon className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
              </button>
            )}

            {/* District / metro / tags — shared with compact venue rows. */}
            <LocationMetaList district={district} metro={metro} tags={tags} />

            {/* Desktop actions stay aligned to the bottom of the text column. */}
            <div className="mt-auto hidden flex-wrap gap-3 md:flex">
              {mapsHref && (
                <a
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-[#141210] px-5 py-2.5 text-[14px] font-semibold text-[#FAF7F1] transition-colors hover:bg-black"
                >
                  Маршрут <span aria-hidden>→</span>
                </a>
              )}
              {placeHref && (
                <a
                  href={placeHref}
                  className="inline-flex items-center gap-2 rounded-full border border-[rgba(20,18,16,0.18)] bg-[#FAF7F1] px-5 py-2.5 text-[14px] font-semibold text-[#141210] transition-colors hover:border-[#141210]"
                >
                  Подробнее о месте
                </a>
              )}
            </div>
          </div>

          {/* ── Right: map ── */}
          {hasMap && (
            <div
              className="relative rounded-[18px] border border-[rgba(20,18,16,0.10)] bg-[#FAF7F1] p-2"
              style={{ minHeight: 280 }}
            >
              <LocationMap name={name} lat={lat} lng={lng} mapUrl={mapUrl} className="aspect-[4/3] min-h-[264px] rounded-[14px]" />
            </div>
          )}

          {/* On mobile, actions follow the map instead of appearing above it. */}
          {(mapsHref || placeHref) && (
            <div className="flex flex-wrap gap-3 md:hidden">
              {mapsHref && (
                <a
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-[#141210] px-5 py-2.5 text-[14px] font-semibold text-[#FAF7F1] transition-colors hover:bg-black"
                >
                  Маршрут <span aria-hidden>→</span>
                </a>
              )}
              {placeHref && (
                <a
                  href={placeHref}
                  className="inline-flex items-center gap-2 rounded-full border border-[rgba(20,18,16,0.18)] bg-[#FAF7F1] px-5 py-2.5 text-[14px] font-semibold text-[#141210] transition-colors hover:border-[#141210]"
                >
                  Подробнее о месте
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
