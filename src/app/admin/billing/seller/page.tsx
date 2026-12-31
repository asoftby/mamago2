import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminSellerForm } from "@/components/admin/billing/AdminSellerForm";
import { SELLER_DRAFT } from "@/lib/billing/seller";

export default async function AdminSellerPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");
  const saved = await prisma.billingSeller.findUnique({ where: { id: "singleton" } });
  const { name, unp, address, email, bankAccount, bankName, bankCode } = saved ?? SELLER_DRAFT;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <AdminPageHeader title="Наши реквизиты" subtitle="Получатель во всех счетах. Пока реквизиты не сохранены, счета не выставляются." />
      <AdminSellerForm initial={{ name, unp, address, email, bankAccount, bankName, bankCode }} saved={Boolean(saved)} />
    </div>
  );
}
