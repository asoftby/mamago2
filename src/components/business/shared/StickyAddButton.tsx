import Link from "next/link";
import { PlusIcon } from "@/components/icons/solar";

const CLASS = "flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#0369A1] px-5 text-[16px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2";

/** Главное «добавить» кабинета: всегда под рукой у нижнего края экрана. */
export function StickyAddButton({ label, ...action }: { label: string } & ({ href: string } | { onClick: () => void })) {
  const content = <><PlusIcon className="h-5 w-5" />{label}</>;
  return (
    <div className="sticky bottom-0 z-20 -mx-4 bg-gradient-to-t from-white via-white/95 to-transparent px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 sm:-mx-6 sm:px-6">
      {"href" in action
        ? <Link href={action.href} className={CLASS}>{content}</Link>
        : <button type="button" onClick={action.onClick} className={CLASS}>{content}</button>}
    </div>
  );
}
