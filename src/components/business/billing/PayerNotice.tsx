import Link from "next/link";
import { BUSINESS_BILLING_REQUISITES_HREF } from "@/lib/business/navigation";

/** Shown wherever money starts while the business has no details to put on an invoice. */
export function PayerNotice() {
  return (
    <p role="status" className="rounded-2xl bg-[#FBEAEA] p-4 text-[14px] text-[#9B1C31]">
      Чтобы выставлять счета, обязательно заполните реквизиты.{" "}
      <Link className="font-semibold underline" href={BUSINESS_BILLING_REQUISITES_HREF}>Заполнить реквизиты</Link>
    </p>
  );
}
