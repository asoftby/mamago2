import type { ClassSlot } from "@/lib/offers/classUpcoming";
import { classSlotDayLabel, classSlotKey } from "@/lib/offers/classSlotLabel";
import { cn } from "@/lib/utils";

/** Ближайшие дни занятий: одни и те же на странице и в окне записи. */
export function ClassSlotChips({ slots, value, onChange }: {
  slots: readonly ClassSlot[];
  value: ClassSlot | null;
  onChange: (slot: ClassSlot) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Ближайшие занятия">
      {slots.map((slot) => {
        const active = value !== null && classSlotKey(value) === classSlotKey(slot);
        return (
          <button key={classSlotKey(slot)} type="button" aria-pressed={active} onClick={() => onChange(slot)}
            className={cn("rounded-[18px] px-2 py-3 text-center transition-colors",
              active ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210] hover:bg-[#ECE6DD]")}>
            <span className="block text-[14px] font-medium">{classSlotDayLabel(slot.date)}</span>
            <span className="block text-[17px] font-semibold">{slot.time}</span>
          </button>
        );
      })}
    </div>
  );
}
