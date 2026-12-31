import type { ReactNode } from "react";
import { ActivityTicketCard, type ActivityTicketSource } from "./ActivityTicketCard";

/** Шапка окна заявки: заголовок в строке крестика, под ним билет. */
export function SaveActivityHeader({ heading, ticket }: { heading: ReactNode; ticket: ActivityTicketSource }) {
  return (
    <>
      <h2 className="t-window flex min-h-10 items-center pr-12 text-[#141210]">{heading}</h2>
      <div style={{ marginTop: 18, marginBottom: 18 }}>
        <ActivityTicketCard source={ticket} />
      </div>
    </>
  );
}
