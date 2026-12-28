"use client";

import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const BUTTON = "h-14 w-full rounded-full text-[16px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 disabled:opacity-50";
const PRIMARY = `${BUTTON} bg-[#0369A1] text-white`;
const SECONDARY = `${BUTTON} bg-white text-[#141210]`;

/**
 * The one «leave the editor?» window for every wizard: a bottom sheet on phones.
 * With `onSaveDraft` it offers to save; without it staying is the main action.
 */
export function LeaveEditorDialog({ open, onOpenChange, title, description, busy = false, onSaveDraft, onLeave }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  busy?: boolean;
  onSaveDraft?: () => void;
  onLeave: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="gap-2 border-0 bg-[#FBF8F4] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6 sm:max-w-md sm:rounded-[24px]">
        <AlertDialogTitle className="text-center text-[22px] text-[#141210]">{title}</AlertDialogTitle>
        <AlertDialogDescription className="mb-3 text-center text-[15px] text-[#6F675F]">{description}</AlertDialogDescription>
        {onSaveDraft ? (
          <>
            <button type="button" disabled={busy} onClick={onSaveDraft} className={PRIMARY}>{busy ? "Сохраняем…" : "Сохранить черновик"}</button>
            <button type="button" disabled={busy} onClick={onLeave} className={SECONDARY}>Не сохранять</button>
            <AlertDialogCancel disabled={busy} className="mt-0 h-12 w-full border-0 bg-transparent text-[16px] font-semibold text-[#6F675F] shadow-none hover:bg-transparent">Отмена</AlertDialogCancel>
          </>
        ) : (
          <>
            <AlertDialogCancel className={`${PRIMARY} mt-0 border-0 shadow-none hover:bg-[#0369A1] hover:text-white`}>Остаться</AlertDialogCancel>
            <button type="button" onClick={onLeave} className={SECONDARY}>Уйти</button>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
