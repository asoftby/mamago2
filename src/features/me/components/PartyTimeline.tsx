import Image from "next/image";
import type { ReactNode } from "react";
import { CheckCircle2, Clock3 } from "@/components/icons/solar";
import { parseProgramStep } from "@/features/birthday/builder/components/OfferSheet";
import { cn } from "@/lib/utils";

/** Сценарий праздника по исполнителям: один вид для родителя и для тех, кому он его переслал. */
export type PartyTone = "done" | "wait" | "problem" | "idle";

export type PartyTimelineItem = {
  id: string;
  title: string;
  performer?: string | null;
  image?: string | null;
  address?: string | null;
  /** Public booking phone, shown to the parent once the performer confirmed. */
  phone?: string | null;
  /** Program the business published for the offer, one step per line. */
  program?: string[];
  /** Parts of a package, performed by the same company. */
  includes?: string[];
  price?: string | null;
  tone: PartyTone;
  status: string;
  /** Parent-only actions under the card. */
  children?: ReactNode;
};

const TONE: Record<PartyTone, string> = {
  done: "bg-[#E6F4EA] text-[#1E6B3A]",
  wait: "bg-[#FFE8DC] text-[#A84A22]",
  problem: "bg-[#FDECEB] text-[#B3261E]",
  idle: "bg-white text-[#6F675F]",
};

function Step({ tone, last, children }: { tone: PartyTone; last?: boolean; children: ReactNode }) {
  return (
    <li className="relative flex gap-3 pb-4">
      {!last && <span aria-hidden className="absolute bottom-0 left-[13px] top-7 w-0.5 bg-[#ECE6DD]" />}
      <span aria-hidden className={cn("relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full", tone === "idle" ? "bg-[#F6F1E9] text-[#6F675F]" : TONE[tone])}>
        {tone === "done" ? <CheckCircle2 className="size-4" /> : <Clock3 className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

const Mark = ({ children }: { children: ReactNode }) =>
  <p className="pt-1 text-[15px] font-semibold text-[#141210]">{children}</p>;

export function PartyTimeline({ time, items }: { time: string | null; items: PartyTimelineItem[] }) {
  const [start, end] = time?.split("–") ?? [];
  const confirmed = items.filter((item) => item.tone === "done").length;
  return (
    <>
      {items.length > 0 ? (
        <div className="rounded-[20px] bg-[#FFE8DC] p-4">
          <p className="t-card text-[#141210]">Подтверждено {confirmed} из {items.length}</p>
          <div aria-hidden className="mt-3 h-2 overflow-hidden rounded-full bg-white">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(confirmed / items.length * 100)}%` }} />
          </div>
        </div>
      ) : null}
      <ol aria-label="Сценарий праздника" className="m-0 list-none p-0">
        {start ? <Step tone="idle"><Mark>{start} · Начало праздника</Mark></Step> : null}
        {items.map((item, index) => (
          <Step key={item.id} tone={item.tone} last={!end && index === items.length - 1}>
            <section className="space-y-3 rounded-[20px] bg-[#F6F1E9] p-4">
              <div className="flex items-start gap-3">
                {item.image ? <Image src={item.image} alt="" width={56} height={56} unoptimized
                  className="size-14 shrink-0 rounded-[14px] bg-white object-cover" /> : null}
                <div className="min-w-0 flex-1">
                  <h2 className="t-card text-[#141210]">{item.title}</h2>
                  {item.performer ? <p className="text-[13px] text-[#6F675F]">{item.performer}</p> : null}
                  {item.address ? <p className="text-[13px] text-[#6F675F]">{item.address}</p> : null}
                </div>
                {item.price ? <span className="shrink-0 font-semibold tabular-nums">{item.price}</span> : null}
              </div>
              <p role="status" className={cn("inline-block rounded-full px-3 py-1 text-[13px] font-semibold", TONE[item.tone])}>{item.status}</p>
              {item.phone ? <a className="block text-[15px] font-semibold underline underline-offset-4"
                href={"tel:" + item.phone.replace(/[^+\d]/g, "")}>{item.phone}</a> : null}
              {item.includes?.length ? <p className="text-[13px] text-[#6F675F]">Входит: {item.includes.join(", ")}</p> : null}
              {item.program?.length ? (
                <ol aria-label="Программа" className="m-0 list-none space-y-1 rounded-[16px] bg-white p-3 text-[14px]">
                  {item.program.map((line, step) => {
                    const { time: at, text } = parseProgramStep(line);
                    return <li key={step} className="flex gap-3">
                      <span className="w-11 shrink-0 tabular-nums text-[#A84A22]">{at ?? "•"}</span>
                      <span className="min-w-0 flex-1">{text}</span>
                    </li>;
                  })}
                </ol>
              ) : null}
              {item.children}
            </section>
          </Step>
        ))}
        {end ? <Step tone="idle" last><Mark>{end} · Окончание</Mark></Step> : null}
      </ol>
    </>
  );
}
