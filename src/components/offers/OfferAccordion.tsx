"use client";

import { BLOCK_HEADING } from "@/components/publication-page/blockTitle";
import { EventBlock } from "@/components/event-page/EventBlock";
import { isRichTextMeaningful } from "@/lib/richtext/utils";
import { useState } from "react";
import type { OfferPageData } from "@/lib/offer/offerPageTypes";
import { RichContentRenderer } from "@/components/content/RichContentRenderer";
import { DaySchedule } from "./DaySchedule";
import { cn } from "@/lib/utils";

/* ─── Helpers ─────────────────────────────────────────────────────────────── */

function isEmptyValue(v: unknown): boolean {
  if (v == null) return true;
  const s = String(v).trim();
  if (!s || s === "true" || s === "false") return true;
  if (/^<p>\s*<\/p>$/i.test(s)) return true;
  return false;
}

const HOUSING_LABEL_MAP: Record<string, string> = {
  type: "База",
  rooms: "Комнаты",
  meals: "Питание",
  safety: "Безопасность",
  medical: "Медицина",
  transfer: "Трансфер",
  conditions: "Условия",
  whattobring: "Что взять",
  safetyinfo: "Безопасность",
  medicalinfo: "Медицина",
  provided: "Проживание",
  resort_base: "База",
};

/* ─── AccordionRow ────────────────────────────────────────────────────────── */

function AccordionRow({
  kicker,
  title,
  isOpen,
  onToggle,
  children,
}: {
  kicker: string;
  title: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div style={{ borderTop: "1px solid rgba(20,18,16,0.10)" }}>
      <button
        type="button"
        onClick={onToggle}
        style={{
          width: "100%",
          padding: "16px 0",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          background: "transparent",
          cursor: "pointer",
          textAlign: "left",
          border: 0,
        }}
      >
        <span style={{ display: "flex", alignItems: "baseline", gap: 14, minWidth: 0 }}>
          <span
            style={{
              fontFamily: "var(--font-mono, monospace)",
              fontSize: 10,
              letterSpacing: ".14em",
              textTransform: "uppercase",
              color: isOpen ? "#C24E22" : "rgba(20,18,16,0.45)",
              minWidth: 24,
              flexShrink: 0,
            }}
          >
            {kicker}
          </span>
          <span className={BLOCK_HEADING}>
            {title}
          </span>
        </span>
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: 99,
            border: `1px solid ${isOpen ? "#141210" : "rgba(20,18,16,0.18)"}`,
            background: isOpen ? "#141210" : "transparent",
            color: isOpen ? "#FAF7F1" : "rgba(20,18,16,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 18,
            lineHeight: 1,
            flexShrink: 0,
            transition: "all .2s",
          }}
        >
          {isOpen ? "−" : "+"}
        </span>
      </button>

      <div
        style={{
          maxHeight: isOpen ? 1200 : 0,
          opacity: isOpen ? 1 : 0,
          overflow: "hidden",
          transition: "max-height .35s cubic-bezier(.2,.7,.2,1), opacity .25s",
        }}
      >
        <div style={{ padding: "4px 0 20px 38px" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

/* ─── Section renderers ───────────────────────────────────────────────────── */

function DescriptionContent({ about, description }: { about?: string[]; description?: string }) {
  if (about && about.length > 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 580 }}>
        {about.map((para, i) => (
          <p
            key={i}
            style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: "#3A332B" }}
            dangerouslySetInnerHTML={{ __html: para }}
          />
        ))}
      </div>
    );
  }
  if (description) {
    return (
      <RichContentRenderer
        html={description}
        className={cn(
          "prose-p:my-1.5 prose-p:text-[14px] prose-p:leading-[1.55] prose-p:text-[#3A332B]",
          "prose-ul:my-2 prose-li:text-[14px] prose-li:text-[#3A332B]",
          "prose-strong:font-semibold prose-strong:text-[#141210]",
          "max-w-[580px]",
        )}
      />
    );
  }
  return null;
}

function HousingContent({ entries }: { entries: Array<[string, string]> }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 24px", maxWidth: 580 }}>
      {entries.map(([label, value], i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{
            fontFamily: "var(--font-mono, monospace)",
            fontSize: 10,
            letterSpacing: ".14em",
            textTransform: "uppercase",
            color: "rgba(20,18,16,0.45)",
          }}>
            {label}
          </span>
          <span style={{ fontSize: 14, lineHeight: 1.45, color: "#3A332B" }}>{value}</span>
        </div>
      ))}
    </div>
  );
}

/* ─── Main component ─────────────────────────────────────────────────────── */

interface OfferAccordionProps {
  data: OfferPageData;
}

export function OfferAccordion({ data }: OfferAccordionProps) {
  const [openItems, setOpenItems] = useState<Set<string>>(
    () => new Set(["about", "schedule", "housing"]),
  );
  const toggle = (k: string) =>
    setOpenItems((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const hasDescription = Boolean(data.about?.length || data.description);

  const dayScheduleItems = data.daySchedule ?? [];
  const housingEntries = Object.entries(data.accommodation ?? {})
    .map(([k, v]): [string, string] => [HOUSING_LABEL_MAP[k] ?? k, String(v ?? "").trim()])
    .filter(([, v]) => !isEmptyValue(v));

  if (!hasDescription && dayScheduleItems.length === 0 && housingEntries.length === 0) return null;

  let kickerIndex = 1;

  return (
    <div>
      {hasDescription && (
        <AccordionRow
          kicker={String(kickerIndex++).padStart(2, "0")}
          title={<><span style={{ fontFamily: "var(--font-sans)" }}>Описание </span>предложения</>}
          isOpen={openItems.has("about")}
          onToggle={() => toggle("about")}
        >
          <DescriptionContent about={data.about} description={data.description} />
        </AccordionRow>
      )}

      {dayScheduleItems.length > 0 && (
        <AccordionRow
          kicker={String(kickerIndex++).padStart(2, "0")}
          title={<><span style={{ fontFamily: "var(--font-sans)" }}>Расписание </span>дня</>}
          isOpen={openItems.has("schedule")}
          onToggle={() => toggle("schedule")}
        >
          <DaySchedule items={dayScheduleItems} />
        </AccordionRow>
      )}

      {housingEntries.length > 0 && (
        <AccordionRow
          kicker={String(kickerIndex++).padStart(2, "0")}
          title="Проживание"
          isOpen={openItems.has("housing")}
          onToggle={() => toggle("housing")}
        >
          <HousingContent entries={housingEntries} />
        </AccordionRow>
      )}

      <div style={{ borderTop: "1px solid rgba(20,18,16,0.10)" }} />
    </div>
  );
}

/** Public detail pages never substitute demonstration schedules or housing. */
export function OfferUniqueSections({ data }: OfferAccordionProps) {
  const daySchedule = (data.daySchedule ?? []).filter((item) => isRichTextMeaningful(item.title ?? ""));
  const housing = Object.entries(data.accommodation ?? {})
    .filter(([, value]) => typeof value === "string" && !isEmptyValue(value) && isRichTextMeaningful(value))
    .map(([key, value]): [string, string] => [HOUSING_LABEL_MAP[key.toLowerCase()] ?? key, String(value).trim()]);
  return (
    <>
      {daySchedule.length > 0 && (
        <EventBlock title="Расписание дня">
          <DaySchedule items={daySchedule} />
        </EventBlock>
      )}
      {housing.length > 0 && (
        <EventBlock title="Проживание и условия">
          <HousingContent entries={housing} />
        </EventBlock>
      )}
    </>
  );
}
