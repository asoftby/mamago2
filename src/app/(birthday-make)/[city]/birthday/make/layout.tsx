import type { ReactNode } from "react";

// Release visibility is a discovery policy, not a direct-link access policy.
// Actual pages and APIs retain publication/owner/authorization checks.
export default function DirectLinkLayout({ children }: { children: ReactNode }) {
  return children;
}
