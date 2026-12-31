import { AccountIcon, ArrowRightIcon, BuildingsIcon, ShieldUserIcon } from "@/components/icons/solar";

export type Cabinet = "public" | "business" | "admin";

/** Переходы между кабинетами: цвет строки — того кабинета, куда она ведёт. */
const CABINETS = {
  public: { label: "Личный профиль", Icon: AccountIcon, tone: "bg-[#FFF1EA] text-[#9A3F1A]" },
  business: { label: "Бизнес-кабинет", Icon: BuildingsIcon, tone: "bg-[#E0F2FE] text-[#075985]" },
  admin: { label: "Администраторская", Icon: ShieldUserIcon, tone: "bg-[#EFEDE9] text-[#3F3A34]" },
};

export const CABINET_TILE =
  "flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-4 text-left text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-current";

export function CabinetTiles({ targets, onOpen }: { targets: Cabinet[]; onOpen: (target: Cabinet) => void }) {
  return (
    <div className="space-y-2">
      {targets.map((target) => {
        const { label, Icon, tone } = CABINETS[target];
        return (
          <button key={target} type="button" className={`${CABINET_TILE} ${tone}`} onClick={() => onOpen(target)}>
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">{label}</span>
            <ArrowRightIcon className="h-5 w-5 shrink-0" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
