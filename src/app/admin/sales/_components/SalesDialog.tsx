"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { FormError } from "./fields";

/** Window of one short form: the save button stays in sight, the fields scroll. */
export function SalesDialog({ title, subtitle, submitLabel = "Сохранить", pending, error, onClose, onSubmit, children }: {
  title: string;
  subtitle?: string;
  submitLabel?: string;
  pending: boolean;
  error: string;
  onClose: () => void;
  onSubmit?: () => void;
  children: React.ReactNode;
}) {
  const formId = useId();
  return (
    <ResponsiveOverlay open heightMode="content" title={title} subtitle={subtitle} a11yTitle={title} dismissible={!pending}
      onOpenChange={(open) => { if (!open && !pending) onClose(); }}
      footer={onSubmit ? (
        <div className="space-y-2 p-4">
          <FormError>{error}</FormError>
          <Button type="submit" form={formId} size="lg" className="w-full" disabled={pending}>{pending ? "Сохраняем…" : submitLabel}</Button>
        </div>
      ) : undefined}>
      {/* A named method keeps the typed text out of the address bar before hydration. */}
      <form id={formId} method="post" autoComplete="off" noValidate className="space-y-5 p-4 sm:p-5"
        onSubmit={(event) => { event.preventDefault(); onSubmit?.(); }}>
        {children}
        {onSubmit ? null : <FormError>{error}</FormError>}
      </form>
    </ResponsiveOverlay>
  );
}
