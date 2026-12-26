/**
 * Onboarding layout - provides basic styling without business guard
 * Auth is checked in the page itself
 */
export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-white px-6 py-8 sm:py-12">
      {children}
    </div>
  );
}
