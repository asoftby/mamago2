import Link from "next/link";
import { DEFAULT_CITY_HUB_PATH } from "@/lib/intent";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col justify-center px-6 py-12">
      <h1 className="text-[40px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#141210]">
        Тут ничего нет
      </h1>
      <p className="mb-8 mt-3.5 text-[18px] leading-[1.45] text-[#5C544B]">
        Возможно, событие уже прошло. Подберём другое?
      </p>
      <Link
        href={DEFAULT_CITY_HUB_PATH}
        className="flex h-[60px] items-center justify-center rounded-full bg-primary text-[17px] font-semibold text-white"
      >
        Что есть сейчас
      </Link>
      <Link
        href="/search"
        className="mt-2.5 flex h-[60px] items-center justify-center rounded-full bg-[#F6F1E9] text-[17px] font-semibold text-[#141210] hover:bg-[#ECE6DD]"
      >
        Найти по названию
      </Link>
    </main>
  );
}
