import { WorkProfile } from "@/components/account/WorkProfile";

export const metadata = { title: "Профиль" };

export default function AdminProfilePage() {
  return <WorkProfile surface="admin" />;
}
