import { getCurrentUser } from "@/lib/auth/server";
import { NotificationsPageClient } from "./NotificationsPageClient";
import { redirectToLogin } from "@/lib/auth/requireAuthRedirect";

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  if (!user) {
    await redirectToLogin({ redirectTo: "/notifications" });
  }

  return (
    <div className="mx-auto w-full max-w-2xl pb-8 lg:pt-4">
      <NotificationsPageClient />
    </div>
  );
}
