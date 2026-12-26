import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons/solar";

/** «В раздел»: круглая стрелка справа от заголовка блока. */
export function SectionArrowLink({ href, label, onClick }: { href: string; label: string; onClick?: () => void }) {
  return (
    <Link
      href={href}
      aria-label={label}
      onClick={onClick}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] outline-none hover:bg-[#ECE6DD] focus-visible:ring-2 focus-visible:ring-[#EF8759]"
    >
      <ArrowRightIcon className="h-5 w-5" />
    </Link>
  );
}
