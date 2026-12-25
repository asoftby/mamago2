import { CheckIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";

/** Чипы каналов уведомления: один вид в личном профиле и в кабинете бизнеса. */
export function ChannelChips<T extends string>({ label, channels, accentClassName, isDisabled, onToggle }: {
  label: string;
  channels: ReadonlyArray<{ key: T; title: string; on: boolean }>;
  /** Фон включённого чипа. */
  accentClassName: string;
  isDisabled: (key: T) => boolean;
  onToggle: (key: T, next: boolean) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {channels.map((channel) => (
        <button key={channel.key} type="button" aria-pressed={channel.on} aria-label={`${label}: ${channel.title}`}
          disabled={isDisabled(channel.key)} onClick={() => onToggle(channel.key, !channel.on)}
          className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium transition-colors",
            channel.on ? cn(accentClassName, "text-white") : "bg-[#F6F1E9] text-[#5C544B]")}>
          {channel.on ? <CheckIcon className="h-4 w-4" /> : null}
          {channel.title}
        </button>
      ))}
    </div>
  );
}
