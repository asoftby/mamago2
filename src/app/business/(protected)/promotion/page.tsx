import { redirect } from "next/navigation";
import { businessRoute } from "@/lib/business/navigation";

/** Отдельного раздела нет: продвижение запускается из карточки публикации, цифры — в её статистике. */
export default function BusinessPromotionPage() {
  redirect(businessRoute("/boost"));
}
