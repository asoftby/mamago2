import { cn } from "@/lib/utils";

/** The one set of form styles for business registration (mockup «Регистрация бизнеса»). */
export const BIZ = {
  title: "m-0 text-[28px] font-semibold leading-[1.15] tracking-[-.02em] text-[#141210]",
  lead: "mt-2.5 text-[16px] leading-[1.45] text-[#5C544B]",
  label: "mb-2 block text-[14px] font-semibold text-[#141210]",
  field: "h-[54px] w-full rounded-[18px] border border-[#CFC8BF] bg-white px-[18px] text-[17px] text-[#141210] shadow-none placeholder:text-[#8A8179] md:text-[17px] focus-visible:border-[#0369A1] focus-visible:ring-2 focus-visible:ring-[#0369A1]/25",
  hint: "mt-1.5 text-[13px] leading-[1.4] text-[#5C544B]",
  error: "mt-1.5 text-[13px] text-[#B3261E]",
  primary: "h-14 w-full rounded-full bg-[#0369A1] px-4 text-[17px] font-semibold text-white shadow-none hover:bg-[#004A70] disabled:bg-[#ECE6DD] disabled:text-[#5C544B] disabled:opacity-100",
  soft: "h-[46px] rounded-full bg-[#F6F1E9] px-5 text-[15px] font-medium text-[#141210] hover:bg-[#ECE6DD]",
  confirm: "h-[46px] rounded-full bg-[#E0F2FE] px-5 text-[15px] font-semibold text-[#004A70] shadow-none hover:bg-[#CDEAFB] disabled:bg-[#ECE6DD] disabled:text-[#6F675F] disabled:opacity-100",
  card: "rounded-[20px] px-[18px] py-4 text-[15px] leading-[1.45]",
  tone: {
    neutral: "bg-[#F6F1E9] text-[#141210]",
    success: "bg-[#E8F5EE] text-[#14603F]",
    warning: "bg-[#FFF4E0] text-[#8A4B00]",
    danger: "bg-[#FDECEB] text-[#B3261E]",
  },
} as const;

/** Pill radios: a native radio group, so the form validates and submits as before. */
export function ChoiceChips<T extends string>({ legend, name, value, options, onChange, required }: {
  legend: string;
  name: string;
  value: T | "";
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  required?: boolean;
}) {
  return (
    <fieldset className="min-w-0 border-0 p-0">
      <legend className={BIZ.label}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, label]) => (
          <label key={id} className={cn(
            "flex h-[46px] flex-auto cursor-pointer items-center justify-center rounded-full px-3.5 text-[15px] font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#141210]",
            value === id ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#141210] hover:bg-[#ECE6DD]",
          )}>
            <input type="radio" className="sr-only" name={name} value={id} required={required} checked={value === id} onChange={() => onChange(id)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
