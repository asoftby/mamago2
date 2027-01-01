"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import Link from "next/link";
import { useAuthCredentialsFlow, type AuthFlowMode } from "@/lib/auth/useAuthCredentialsFlow";
import { getPostAuthContext } from "@/lib/post-auth";
import type { AuthEntryPoint } from "@/lib/post-auth";

/** Тот же вид, что у окна «Когда идём?»: крупные поля без рамок и круглые кнопки. */
const INPUT_CLASS =
  "h-14 w-full rounded-[18px] border-0 bg-[#F6F1E9] px-5 text-[16px] text-[#141210] placeholder:text-[#8A8179] outline-none focus:ring-2 focus:ring-[#EF8759]";

const AUTH_MODES = [
  { value: "login", label: "Войти" },
  { value: "register", label: "Регистрация" },
] as const;

export interface AuthFormProps {
  open: boolean;
  onRequestClose: () => void;
  nextHref: string;
  title: string;
  subtitle: string;
  /** Явный post-auth source; если не задан — читается из getPostAuthContext() (актуально до первого commit эффекта у родителя). */
  postAuthSource?: AuthEntryPoint;
  /** После успешного login/register (родитель запускает post-auth pipeline). */
  onAuthSuccess?: () => void | Promise<void>;
  /** Не редиректить сразу — см. post-auth completion. */
  deferNavigation?: boolean;
  /** Родитель даёт свой close (например шапка My Plan shell). */
  hideCloseButton?: boolean;
  /** Стартовый сценарий full-page/modal auth. */
  initialMode?: AuthFlowMode;
  /** Optional email prefill for trusted continuation flows such as invitations. */
  initialEmail?: string;
  /** Lock email field for token-bound auth flows such as invitations. */
  emailReadOnly?: boolean;
  /** Keep invitation token through login/register. */
  invitationToken?: string;
  /** Внешнее уведомление над формой: reset success и т.п. */
  notice?: ReactNode;
  /** Что сохраняем — показывается под заголовком. */
  cover?: ReactNode;
  /** Без собственной карточки: форма стоит внутри чужого окна. */
  embedded?: boolean;
  /** Картинка до верха окна, вокруг крестика контейнера. */
  bleedCover?: boolean;
}

/** Единый auth source of truth для modal/bottom-sheet/full-page. */
// На телефоне обложка идёт от края до края: углы скругляет сама шторка, крестик лежит поверх.
// На десктопе это карточка внутри окна с вырезом под крестик.
const COVER_BLEED =
  "-mx-6 w-[calc(100%+3rem)] max-w-none lg:-mx-2 lg:w-[calc(100%+1rem)] lg:rounded-3xl lg:[mask-image:radial-gradient(circle_at_calc(100%-20px)_20px,transparent_27px,#000_27.5px)]";

export function AuthForm({
  open,
  onRequestClose,
  nextHref,
  title,
  subtitle,
  postAuthSource,
  onAuthSuccess,
  deferNavigation = false,
  hideCloseButton = false,
  initialMode = "login",
  initialEmail = "",
  emailReadOnly = false,
  invitationToken,
  notice,
  cover,
  embedded = false,
  bleedCover = false,
}: AuthFormProps) {
  const resolvedSource = postAuthSource ?? getPostAuthContext()?.source;
  const isMyPlanEntry = !embedded && resolvedSource === "my_plan";

  const flow = useAuthCredentialsFlow({
    open,
    nextHref,
    onAuthSuccess,
    skipRedirectAfterAuth: deferNavigation,
    finishContext: "modal",
    initialMode,
    initialEmail,
    invitationToken,
  });

  const {
    mode,
    switchMode,
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    setShowPassword,
    loading,
    error,
    submitLogin,
    submitRegister,
    activationNotice,
    resendSecondsLeft,
    resendActivationLink,
    useDifferentEmail,
  } = flow;

  async function handleCredentialsSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (mode === "login") await submitLogin();
    else await submitRegister();
  }

  return (
    <div className={cn("relative w-full", !embedded && "mx-auto max-w-[400px]")}>
      <div
        data-auth-card={embedded ? undefined : true}
        className={cn(
          "relative w-full space-y-4",
          !embedded && "rounded-3xl bg-white px-6 pb-6 pt-[18px]",
          !embedded && !isMyPlanEntry && "border border-neutral-200/80 shadow-md",
        )}
      >
        {!hideCloseButton ? (
          <ModalCloseButton onClick={onRequestClose} className="absolute right-4 top-4 !mt-0" />
        ) : null}

        {/* Общая обложка входа. Если передана своя (билет сохраняемого события), вторую не показываем.
            Размеры заданы, чтобы форма не прыгала при загрузке. */}
        {cover ? null : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/auth/auth-snowballs-v2.svg"
            alt="Семья играет в снежки"
            width={960}
            height={400}
            data-auth-cover={bleedCover ? "bleed" : undefined}
            className={cn("aspect-[12/5] h-auto bg-[#DCEBF2]", bleedCover ? COVER_BLEED : "w-full rounded-3xl")}
          />
        )}

        {!isMyPlanEntry ? (
          <div>
            <h2 className={cn("text-[30px] font-semibold leading-tight tracking-[-0.025em] text-[#141210]", !hideCloseButton && "pr-12")}>
              {title}
            </h2>
            <p className="mt-2 text-[15px] leading-snug text-[#5C544B]">{subtitle}</p>
          </div>
        ) : null}

          {notice ? <div>{notice}</div> : null}

          {cover}

          <SegmentedControl aria-label="Вход или регистрация" options={AUTH_MODES} value={mode} onChange={switchMode} />

          <form onSubmit={handleCredentialsSubmit} className="space-y-3">
            <input
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              required
              autoComplete="email"
              readOnly={emailReadOnly}
              className={INPUT_CLASS}
            />

            <div className="relative">
              <input
                name="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Пароль"
                required
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                className={INPUT_CLASS + " pr-28"}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-md p-1 text-[14px] font-medium text-[#5C544B] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]"
                aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
              >
                {showPassword ? "Скрыть" : "Показать"}
              </button>
            </div>

            {mode === "login" && (
              <div className="flex justify-end">
                <Link
                  href="/forgot-password"
                  className="text-[14px] font-medium text-[#5C544B] underline-offset-2 hover:underline"
                >
                  Забыли пароль?
                </Link>
              </div>
            )}

            {activationNotice ? (
              <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2.5 space-y-2">
                {activationNotice.delivered ? (
                  <>
                    <p className="text-sm font-medium text-blue-900">
                      Мы перенесли вашу учётную запись в новую версию mamaGo
                    </p>
                    <p className="text-sm text-blue-700">
                      Чтобы завершить перенос и войти, перейдите по ссылке, которую мы отправили на{" "}
                      <span className="font-medium">{activationNotice.maskedEmail}</span>.
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-blue-700">
                    Не удалось отправить ссылку. Попробуйте ещё раз немного позже.
                  </p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
                  <button
                    type="button"
                    onClick={resendActivationLink}
                    disabled={loading || resendSecondsLeft > 0}
                    className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2 disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    {resendSecondsLeft > 0
                      ? `Отправить ссылку повторно (${resendSecondsLeft}с)`
                      : "Отправить ссылку повторно"}
                  </button>
                  <button
                    type="button"
                    onClick={useDifferentEmail}
                    className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2"
                  >
                    Указать другой email
                  </button>
                </div>
              </div>
            ) : (
              error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 space-y-2">
                  <p className="text-sm text-red-600">{error}</p>
                  {mode === "register" && error.includes("уже существует") && (
                    <button
                      type="button"
                      onClick={() => switchMode("login")}
                      className="text-xs text-red-700 hover:text-red-900 underline underline-offset-2 font-medium"
                    >
                      Войти в существующий аккаунт
                    </button>
                  )}
                </div>
              )
            )}

            <button type="submit" disabled={loading} className="h-[60px] w-full cursor-pointer touch-manipulation rounded-full bg-[#EF8759] text-[17px] font-semibold text-white outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-[#141210] disabled:cursor-not-allowed disabled:opacity-50">
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden />
                  Загрузка...
                </span>
              ) : isMyPlanEntry ? (
                "Продолжить"
              ) : mode === "login" ? (
                "Войти"
              ) : (
                "Создать аккаунт"
              )}
            </button>
          </form>

          {mode === "register" && (
            <p className="text-xs text-neutral-400 text-center leading-relaxed px-2">
              Продолжая, вы соглашаетесь с{" "}
              <Link
                href="/terms"
                className="text-neutral-600 hover:text-neutral-900 underline underline-offset-2"
              >
                условиями использования
              </Link>{" "}
              и{" "}
              <Link
                href="/privacy"
                className="text-neutral-600 hover:text-neutral-900 underline underline-offset-2"
              >
                политикой конфиденциальности
              </Link>
            </p>
          )}
      </div>
    </div>
  );
}
