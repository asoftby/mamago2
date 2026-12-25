"use client";

import { useRouter } from "next/navigation";
import { BIZ } from "@/components/business/onboardingStyles";
import { Button } from "@/components/ui/button";
import { navigateToSurface } from "@/lib/routing/clientNavigation";

export function VerificationPendingNextSteps() {
  const router = useRouter();

  return (
    <Button type="button" variant="business" className={`mt-5 ${BIZ.primary}`} onClick={() => navigateToSurface(router, { targetSurface: "public", targetPath: "/" })}>
      Открыть mamaGo
    </Button>
  );
}
