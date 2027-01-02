import { SALES_STAGE_LABELS, type SalesStage } from "@/features/sales/model";

const TONE: Partial<Record<SalesStage, string>> = {
  PAYMENT_PENDING: "bg-amber-50 text-amber-800",
  WON: "bg-green-50 text-green-700",
  LOST: "bg-red-50 text-red-700",
};

export function Tag({ children, className = "bg-[#F6F1E9] text-[#141210]" }: { children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>{children}</span>;
}

export const StageTag = ({ stage }: { stage: SalesStage }) => <Tag className={TONE[stage]}>{SALES_STAGE_LABELS[stage]}</Tag>;
