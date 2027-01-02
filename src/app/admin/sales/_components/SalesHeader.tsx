import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Chip } from "@/components/ui/Chip";
import { salesPath } from "@/features/sales/model";
import { AddClientButton } from "./AddClientButton";

const TABS = [
  { id: "today", label: "Сегодня", href: salesPath() },
  { id: "funnel", label: "Воронка", href: salesPath("/funnel") },
  { id: "clients", label: "Клиенты", href: salesPath("/clients") },
] as const;

export function SalesHeader({ tab }: { tab: (typeof TABS)[number]["id"] }) {
  return (
    <>
      <AdminPageHeader title="Продажи" actions={<AddClientButton />} />
      <nav aria-label="Продажи" className="flex gap-2">
        {TABS.map((item) => (
          <Chip key={item.id} asChild active={item.id === tab}>
            <Link href={item.href} aria-current={item.id === tab ? "page" : undefined}>{item.label}</Link>
          </Chip>
        ))}
      </nav>
    </>
  );
}
