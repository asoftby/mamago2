/**
 * One sticky-bar hint for every business wizard: show what still blocks
 * «Далее» right above the button instead of a toast that disappears.
 */
export function formatWizardStepIssues(issues: readonly string[]): string | undefined {
  const unique = [...new Set(issues.map((issue) => issue.trim()).filter(Boolean))];
  if (unique.length === 0) return undefined;
  return unique.length > 3
    ? `${unique.slice(0, 3).join(" · ")} · ещё ${unique.length - 3}`
    : unique.join(" · ");
}
