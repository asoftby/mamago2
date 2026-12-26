import Link from "next/link";
import { PageCloseButton } from "@/components/ui/page-close-button";
import { isPasswordResetTokenValid } from "@/server/auth/password-reset";
import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata = {
  title: "Новый пароль — mamaGo",
};

export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const tokenIsValid = await isPasswordResetTokenValid(token);

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-white px-4 py-8">
      <PageCloseButton href="/login" />
      <div className="w-full max-w-[420px]">
        {tokenIsValid ? (
          <ResetPasswordForm token={token} />
        ) : (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#141210]">Ссылка больше не действует</h1>
              <p className="text-[15px] leading-6 text-[#6F675F]">
                Срок действия ссылки истёк или она уже была использована. Запросите новую ссылку —
                это займёт меньше минуты.
              </p>
            </div>

            <Link
              href="/forgot-password"
              className="flex h-14 w-full items-center justify-center rounded-full bg-[#EF8759] text-[16px] font-semibold text-white transition-colors hover:bg-primary-hover"
            >
              Получить новую ссылку
            </Link>

            <div className="text-center">
              <Link
                href="/login"
                className="text-[15px] text-[#6F675F] transition-colors hover:text-[#141210]"
              >
                Вернуться ко входу
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
