"use client";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import {
  PlanNewTaskScreen,
  type PlanNewTaskPerson,
} from "@/features/my-plan/components/v3/PlanNewTaskScreen";
import { todayKey } from "@/lib/date/dateKey";
import { SELF_LABEL } from "@/lib/family/selfLabel";

/**
 * Full-page "My Plan" uses the exact same new-task form as the widget.
 * Editing an existing manual record stays in ManualPlanEntryDialog.
 */
export function PlanNewTaskDialog({
  open,
  onOpenChange,
  date,
  familyChildren,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  familyChildren: Array<{ id: string; name: string }>;
  onSaved: (date: string) => void;
}) {
  const family = useFamilyPersona();
  const people: PlanNewTaskPerson[] = (family?.personas ?? []).map((person) => ({
    id: person.id,
    name: person.kind === "adult" ? SELF_LABEL : person.displayName?.trim() || "",
    kind: person.kind,
  }));
  // During profile loading, known children remain selectable.
  for (const child of familyChildren) {
    if (!people.some((person) => person.id === child.id)) {
      people.push({ id: child.id, name: child.name, kind: "child" });
    }
  }

  const today = todayKey();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-md flex-col overflow-hidden bg-white p-0 pt-6" aria-describedby={undefined}>
        <DialogTitle className="sr-only">Добавить в план</DialogTitle>
        {open && (
          <PlanNewTaskScreen
            todayIso={today}
            initialDate={date < today ? today : date}
            people={people}
            showBack={false}
            onBack={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
