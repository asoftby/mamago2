"use client";

import { X, Building2, FileText } from "@/components/icons/solar";
import { useRouter } from "next/navigation";
import { BUSINESS_BILLING_REQUISITES_HREF } from "@/lib/business/navigation";

interface FirstTopUpModalProps {
  onClose: () => void;
}

export function FirstTopUpModal({ onClose }: FirstTopUpModalProps) {
  const router = useRouter();

  const handleFillRequisites = () => {
    onClose();
    router.push(BUSINESS_BILLING_REQUISITES_HREF);
  };

  return (
    <div 
      className="biz-sheet fixed inset-0 z-50 flex items-end justify-center bg-black/50 lg:items-center lg:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-topup-modal-title"
      aria-describedby="first-topup-modal-description"
    >
      <div className="bg-white rounded-[22px] shadow-xl max-w-md w-full max-lg:!max-w-none max-lg:!rounded-b-none">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-[#ECE6DD]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[18px] bg-blue-100">
              <Building2 className="w-5 h-5 text-blue-600" />
            </div>
            <h2 id="first-topup-modal-title" className="t-window text-[#141210]">
              Заполните реквизиты
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-[#8B837A] hover:text-[#5C544B] transition-colors"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          <p id="first-topup-modal-description" className="text-[#3A342E] mb-4">
            Перед пополнением баланса необходимо заполнить реквизиты вашей компании.
          </p>

          <div className="rounded-[18px] bg-blue-50 border border-blue-200 p-4 mb-6">
            <p className="text-sm text-blue-900 font-medium mb-2">
              Реквизиты нужны для автоматического формирования:
            </p>
            <ul className="text-sm text-blue-800 space-y-1">
              <li className="flex items-start gap-2">
                <FileText className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>Счетов на оплату</span>
              </li>
              <li className="flex items-start gap-2">
                <FileText className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>Актов выполненных работ</span>
              </li>
              <li className="flex items-start gap-2">
                <FileText className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>Закрывающих документов</span>
              </li>
            </ul>
          </div>

          <p className="text-sm text-[#5C544B] mb-6">
            Заполнение займет всего несколько минут. После этого вы сможете пополнить баланс.
          </p>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="
                flex-1 px-4 py-3 rounded-[18px] font-medium
                bg-[#F6F1E9] text-[#3A342E]
                hover:bg-[#ECE6DD] transition-colors
              "
            >
              Отмена
            </button>
            <button
              onClick={handleFillRequisites}
              className="
                flex-1 px-4 py-3 rounded-[18px] font-medium
                bg-brand text-white
                hover:bg-brand/90 transition-colors
              "
            >
              Заполнить реквизиты
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
