import Link from "next/link";
import { CreditCard } from "lucide-react";

export function BillingPlanWidget({ href }: { href: string }) {
  return (
    <div className="bg-white rounded-[14px] shadow p-6 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[14px] bg-blue-50 flex items-center justify-center">
            <CreditCard className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-[#141210]">Тариф не подключён</h3>
            <p className="text-sm text-[#6F675F]">Тарифный план</p>
          </div>
        </div>
      </div>

      <div className="space-y-3 mb-4">
        <p className="text-sm text-[#5C544B]">
          Реальная биллинговая интеграция ещё не подключена.
        </p>
      </div>

      <Link
        href={href}
        className="block w-full text-center px-4 py-2 bg-[#0369A1] text-white rounded-[14px] hover:bg-[#075985] transition-colors text-sm font-medium"
      >
        Управлять тарифом
      </Link>
    </div>
  );
}
