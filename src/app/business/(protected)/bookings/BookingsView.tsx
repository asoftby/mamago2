"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StickyAddButton } from "@/components/business/shared/StickyAddButton";
import { requestBookingsBadgeRefresh } from "@/components/business/bookings/bookingsBadgeEvents";
import { ManualBookingDialog } from "@/components/business/bookings/ManualBookingDialog";
import { BookingsInbox } from "@/components/business/bookings/inbox/BookingsInbox";
import { isLegacyCalendarView } from "@/lib/business/bookingsInbox";
import { BookingsPageClient } from "./BookingsPageClient";

/**
 * Единый вход: по умолчанию — входящие (?tab=&kind=), календарь доступен по ?view=calendar.
 * Старые ссылки с ?status=, ?date=, ?id=, ?sort= продолжают открывать календарь.
 */
export function BookingsView() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [manualOpen, setManualOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const calendar = isLegacyCalendarView(searchParams);

  return (
    <div className="space-y-4">
      <SegmentedControl
        aria-label="Вид списка"
        options={[{ value: "inbox", label: "Входящие" }, { value: "calendar", label: "Календарь" }]}
        value={calendar ? "calendar" : "inbox"}
        onChange={(view) => router.push(view === "calendar" ? "?view=calendar" : "?tab=action&kind=all")}
      />
      {calendar ? <BookingsPageClient revision={revision} /> : <BookingsInbox />}
      <StickyAddButton label="Новая запись" onClick={() => setManualOpen(true)} />
      {manualOpen ? <ManualBookingDialog
        onClose={() => setManualOpen(false)}
        onCreated={({ bookingId, status, date }) => {
          setManualOpen(false);
          if (calendar && date) setRevision((value) => value + 1);
          requestBookingsBadgeRefresh();
          const params = calendar && date
            ? new URLSearchParams({ view: "calendar", date })
            : new URLSearchParams({ tab: status === "NEW" ? "action" : "upcoming", kind: "standard", request: bookingId });
          router.replace("?" + params, { scroll: false });
        }}
      /> : null}
    </div>
  );
}
