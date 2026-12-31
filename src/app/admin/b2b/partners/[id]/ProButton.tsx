"use client";

import { useState } from "react";
import { AdminProControl, type AdminProPlan, type AdminProTerm } from "@/components/admin/business/AdminProControl";
import { Button } from "@/components/ui/button";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";

export function ProButton({ businessId, term, plans }: { businessId: string; term: AdminProTerm; plans: AdminProPlan[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" className="mt-2" onClick={() => setOpen(true)}>
        {term ? "Продлить Pro" : "Подключить Pro"}
      </Button>
      {open ? (
        <ResponsiveOverlay open onOpenChange={setOpen} title="Тариф Pro" a11yTitle="Тариф Pro">
          <div className="p-4 sm:p-5">
            <AdminProControl embedded businessId={businessId} term={term} plans={plans} />
          </div>
        </ResponsiveOverlay>
      ) : null}
    </>
  );
}
