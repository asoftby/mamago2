import { cn } from "@/lib/utils";
import { AccountIcon, ArrowRightIcon, BuildingsIcon, ShieldUserIcon } from "@/components/icons/solar";

export type Cabinet = "public" | "business" | "admin";

/** Переходы между кабинетами: цвет строки — того кабинета, куда она ведёт. */
const CABINETS = {
  public: { label: "Личный профиль", Icon: AccountIcon, tone: "bg-[#FFF1EA] text-[#9A3F1A]" },
  business: { label: "Бизнес-кабинет", Icon: BuildingsIcon, tone: "bg-[#E0F2FE] text-[#075985]" },
  admin: { label: "Админка", Icon: ShieldUserIcon, tone: "bg-[#EFEDE9] text-[#3F3A34]" },
};

export const CABINET_TILE =
  "flex min-h-[60px] w-full items-center gap-4 rounded-2xl px-4 text-left text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-current";

/** Размер как у строк рядом: на странице «Профиль» крупнее, в выпадающем меню (`compact`) мельче. */
export function CabinetTiles({ targets, onOpen, compact }: { targets: Cabinet[]; onOpen: (target: Cabinet) => void; compact?: boolean }) {
  const icon = compact ? "h-5 w-5 shrink-0" : "h-6 w-6 shrink-0";
  return (
    <div className="space-y-2">
      {targets.map((target) => {
        const { label, Icon, tone } = CABINETS[target];
        return (
          <button key={target} type="button" className={cn(CABINET_TILE, compact && "min-h-[52px] gap-3 text-[15px]", tone)} onClick={() => onOpen(target)}>
            <Icon className={icon} aria-hidden />
            <span className="min-w-0 flex-1">{label}</span>
            <ArrowRightIcon className="h-5 w-5 shrink-0" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
