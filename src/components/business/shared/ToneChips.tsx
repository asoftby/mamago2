import { CheckIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";

const TONE = {
  success: "bg-[#DCEFE2] text-[#1E7A46]",
  muted: "bg-[#E3E0DC] text-[#3A342E]",
};

/** Чипы статуса: выбранный окрашен по смыслу и отмечен галочкой. */
export function ToneChips<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string; tone: keyof typeof TONE }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}
          className={cn("flex h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2",
            value === option.value ? TONE[option.tone] : "bg-white text-[#6F675F]")}>
          {value === option.value ? <CheckIcon className="h-4 w-4" /> : null}
          {option.label}
        </button>
      ))}
    </div>
  );
}
