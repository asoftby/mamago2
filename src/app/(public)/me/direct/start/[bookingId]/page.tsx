import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { buildAuthUrl } from "@/lib/auth/redirectTo";
import {
  BookingDirectError,
  getCustomerBookingChatDraft,
} from "@/server/services/direct/directBookingThread.service";
import { BookingChatComposer } from "./BookingChatComposer";

export default async function BookingChatStartPage({
  params,
}: {
  params: Promise<{ bookingId: string }>;
}) {
  const { bookingId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(buildAuthUrl({ redirectTo: `/me/direct/start/${bookingId}` }));

  let draft;
  try {
    draft = await getCustomerBookingChatDraft({
      bookingRequestId: bookingId,
      customerUserId: user.id,
    });
  } catch (error) {
    if (error instanceof BookingDirectError) notFound();
    throw error;
  }
  if (draft.threadId !== null) redirect(`/me/direct/${draft.threadId}`);
  return (
    <BookingChatComposer
      key={bookingId}
      bookingId={bookingId}
      businessName={draft.businessName}
      publicationTitle={draft.publicationTitle}
    />
  );
}
