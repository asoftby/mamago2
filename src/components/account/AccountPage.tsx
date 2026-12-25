import type { ComponentProps, ReactNode } from "react";
import { BackButton } from "@/components/ui/back-button";
import { Surface } from "@/components/ui/surface";
import { H2 } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

/**
 * Единый каркас страниц личного кабинета `/me/*` (эталон — «Моя семья»).
 * Только разметка: контейнер, кнопка назад, h1, вводный текст, действия.
 * Размер h1 на телефоне (34px) задаёт `.me-page h1` в globals.css.
 */
export type AccountPageProps = {
  title?: ReactNode;
  /** Вместо обычного h1 (например, вкладки разделов со своим h1). */
  heading?: ReactNode;
  lead?: ReactNode;
  /** Родительская страница (не `/me`: ссылку «Мой аккаунт» не показываем). */
  backHref?: string;
  /** Accessible name for the canonical icon-only back control. */
  backLabel?: string;
  /** Кнопки справа от заголовка (например «Настройки»). */
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
};

function accessibleBackLabel(label: string): string {
  return label.replace(/^←\s*/, "").trim() || "Назад";
}

export function AccountPage({
  title,
  heading,
  lead,
  backHref,
  backLabel = "Назад",
  actions,
  className,
  children,
}: AccountPageProps) {
  return (
    <main className={cn("mx-auto min-h-[70vh] w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8", className)}>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          {/* Стрелка назад всегда в одной строке с заголовком. */}
          <div className={cn("min-w-0", backHref && "flex items-center gap-3 [&_h1]:!m-0 [&_h1]:min-w-0 [&_h1]:break-words [&_h1]:!text-[26px] sm:[&_h1]:!text-[34px]")}>
            {backHref ? (
              <BackButton href={backHref} aria-label={accessibleBackLabel(backLabel)} className="h-11 w-11 border-0 bg-[#F6F1E9] text-[#141210] hover:bg-[#EFE9DF]" />
            ) : null}
            {heading ?? <h1 className="text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">{title}</h1>}
          </div>
          {lead ? <p className="mt-2 max-w-2xl text-neutral-600">{lead}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>
      {children}
    </main>
  );
}

/** Карточка кабинета: Surface (белый фон, рамка, радиус 20px) + необязательный H2. */
export function AccountCard({
  title,
  action,
  className,
  children,
  ...rest
}: {
  title?: ReactNode;
  action?: ReactNode;
} & Omit<ComponentProps<"div">, "title">) {
  return (
    <Surface variant="elevated" className={cn("p-6", className)} {...rest}>
      {title || action ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title ? <H2 className="min-w-0">{title}</H2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </Surface>
  );
}
