import Link from "next/link";
import { PlusIcon } from "@/components/icons/solar";

const CLASS = "flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-5 text-base font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2";

/** Главное «добавить» кабинета: всегда под рукой у нижнего края экрана. */
export function StickyAddButton({ label, ...action }: { label: string } & ({ href: string } | { onClick: () => void })) {
  const content = <><PlusIcon className="h-5 w-5" />{label}</>;
  return (
    <div className="sticky bottom-[var(--biz-bar,0px)] z-20 -mx-4 bg-gradient-to-t from-white via-white/95 to-transparent px-4 pb-3 pt-3 sm:-mx-6 sm:px-6">
      {"href" in action
        ? <Link href={action.href} className={CLASS}>{content}</Link>
        : <button type="button" onClick={action.onClick} className={CLASS}>{content}</button>}
    </div>
  );
}
