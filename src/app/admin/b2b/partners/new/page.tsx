import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getCurrentUser } from "@/lib/auth/server";
import { adminPath } from "@/lib/routing/surface";
import { createBusinessDraftAction } from "./actions";

const errors: Record<string, string> = {
  INVALID_INPUT: "Проверьте адрес почты, название и УНП.",
  OWNER_NOT_FOUND: "Активный пользователь с таким адресом почты не найден.",
  ALREADY_EXISTS: "Бизнес-профиль уже существует для этого пользователя или УНП.",
  FORBIDDEN: "Для создания профиля нужен доступ администратора.",
};

export default async function NewBusinessDraftPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") redirect(adminPath("/b2b/partners"));
  const { error } = await searchParams;
  const message = error && Object.hasOwn(errors, error) ? errors[error] : null;

  return (
    <div className="max-w-xl space-y-6 p-4 sm:p-6">
      <Link href={adminPath("/b2b/partners")} className="text-sm text-primary hover:underline">
        ← К контрагентам
      </Link>
      <h1 className="text-2xl font-bold md:text-xl">Новый бизнес-профиль</h1>
      <p className="text-sm text-muted-foreground">
        Вы создаёте черновик. Владелец заполнит данные и отправит профиль на проверку через обычную регистрацию.
      </p>
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      <form action={createBusinessDraftAction} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="owner-email">Электронная почта владельца</Label>
          <Input id="owner-email" name="ownerEmail" type="email" autoComplete="off" maxLength={254} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="business-name">Публичное название</Label>
          <Input id="business-name" name="name" minLength={2} maxLength={120} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="business-unp">УНП</Label>
          <Input id="business-unp" name="unp" inputMode="numeric" pattern="[0-9]{9}" maxLength={9} required />
        </div>
        <Button type="submit">Создать черновик</Button>
      </form>
    </div>
  );
}
