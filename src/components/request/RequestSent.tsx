import Link from "next/link";
import { RS, RsSuccess } from "./requestSheetKit";

/** «Отправлено» после заявки: единое окно для записи на событие и на занятие. */
export function RequestSent({ requestNumber, authenticated, onClose }: {
  requestNumber: number | null;
  authenticated: boolean;
  onClose: () => void;
}) {
  return (
    <RsSuccess title="Отправлено" text="Организатор свяжется с вами для подтверждения. Это ещё не подтверждённая бронь.">
      {requestNumber !== null && <p className="m-0 text-center text-[15px] font-semibold">Заявка № {requestNumber}</p>}
      {authenticated ? (
        <Link href="/me/bookings" className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#EF8759] text-[15px] font-semibold !text-white !no-underline">
          В заявки
        </Link>
      ) : (
        <p className="m-0 text-center text-sm" style={{ color: RS.ink2 }}>
          Вы отправили заявку без входа, поэтому в «Моих записях» её не будет. Сохраните номер: организатор позвонит по телефону.
        </p>
      )}
      <button type="button" onClick={onClose} className="inline-flex min-h-12 w-full items-center justify-center rounded-full border text-[15px] font-semibold" style={{ borderColor: RS.line2 }}>
        Закрыть
      </button>
    </RsSuccess>
  );
}
