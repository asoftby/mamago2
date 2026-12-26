import { ACCOUNT_ROW } from "@/components/account/AccountRow";
import { LogoutIcon } from "@/components/icons/solar";

export function ProfileLogout({ loggingOut, onLogout }: { loggingOut: boolean; onLogout: () => void | Promise<void> }) {
  return (
    <button type="button" className={`${ACCOUNT_ROW} justify-start gap-4 !text-[#9B1C31]`} disabled={loggingOut} onClick={() => void onLogout()}>
      <LogoutIcon className="h-6 w-6 shrink-0" />
      {loggingOut ? "Выход…" : "Выйти"}
    </button>
  );
}
