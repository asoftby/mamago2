import { OFFER_STATUS_LABELS, SALES_STAGE_LABELS, type OfferStatus, type SalesStage } from "@/features/sales/model";

/** One colour per stage on every sales screen: pale for a label, solid for the chosen stage. Blue is beige in this theme, hence cyan. */
const TONE: Record<SalesStage, { pale: string; solid: string }> = {
  FIRST_CONTACT: { pale: "border-[#ECE6DD] bg-[#F6F1E9] text-[#141210]", solid: "" },
  CONTACTED: { pale: "border-cyan-200 bg-cyan-50 text-cyan-800", solid: "bg-cyan-700 hover:bg-cyan-700" },
  OFFER_SENT: { pale: "border-violet-200 bg-violet-50 text-violet-700", solid: "bg-violet-700 hover:bg-violet-700" },
  PAYMENT_PENDING: { pale: "border-amber-200 bg-amber-50 text-amber-800", solid: "bg-amber-700 hover:bg-amber-700" },
  WON: { pale: "border-green-200 bg-green-50 text-green-700", solid: "bg-green-700 hover:bg-green-700" },
  LOST: { pale: "border-red-200 bg-red-50 text-red-700", solid: "bg-red-700 hover:bg-red-700" },
};

/** Colours for a `Chip` that switches the stage. */
export const stageChipClass = (stage: SalesStage, active: boolean) => (active ? TONE[stage].solid : TONE[stage].pale);

export function Tag({ children, className = "bg-[#F6F1E9] text-[#141210]" }: { children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>{children}</span>;
}

export const StageTag = ({ stage }: { stage: SalesStage }) => <Tag className={TONE[stage].pale}>{SALES_STAGE_LABELS[stage]}</Tag>;

const STATUS_TONE: Record<OfferStatus, string | undefined> = {
  need: TONE.PAYMENT_PENDING.pale, nocontact: undefined, wait: TONE.OFFER_SENT.pale, talk: TONE.CONTACTED.pale, claim: TONE.CONTACTED.pale,
  own: TONE.WON.pale, pro: TONE.WON.pale, lost: TONE.LOST.pale, mute: undefined,
};
export const OfferTag = ({ status }: { status: OfferStatus }) => <Tag className={STATUS_TONE[status]}>{OFFER_STATUS_LABELS[status]}</Tag>;
