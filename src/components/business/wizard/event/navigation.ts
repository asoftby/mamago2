import type { Role } from "@prisma/client";
import { canFreelyNavigateWizard } from "../shared/canFreelyNavigateWizard";
import { formatWizardStepIssues } from "../shared/formatStepIssues";
import type { EventFormData } from "./types";
import { validateEventGroup, type EventValidationContext } from "./validation";

export interface EventStepNavigationResult {
  canContinue: boolean;
  issues: string[];
}

/**
 * Staff can freely move between steps. Other editors get actionable feedback
 * from the same step validation that previously disabled the Continue button.
 * Publication and draft validation are deliberately unchanged.
 */
export function evaluateEventStepNavigation({
  role,
  step,
  data,
  context,
  isLoadingGenres,
}: {
  role?: Role | null;
  step: number;
  data: EventFormData;
  context: EventValidationContext;
  isLoadingGenres: boolean;
}): EventStepNavigationResult {
  if (canFreelyNavigateWizard(role)) {
    return { canContinue: true, issues: [] };
  }
  if (isLoadingGenres) {
    return { canContinue: false, issues: ["Дождитесь загрузки жанров"] };
  }
  const validation = validateEventGroup(step, data, context);
  if (validation.isComplete) {
    return { canContinue: true, issues: [] };
  }
  const issues = [...new Set([...validation.errors, ...validation.warnings].filter(Boolean))];
  return {
    canContinue: false,
    issues: issues.length ? issues : ["Заполните обязательные поля этого шага"],
  };
}

export function formatEventStepNavigationIssues(issues: string[]): string | undefined {
  return formatWizardStepIssues(issues);
}
