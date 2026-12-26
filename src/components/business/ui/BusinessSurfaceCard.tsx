import { cn } from "@/lib/utils";

interface BusinessSurfaceCardProps {
  children: React.ReactNode;
  className?: string;
  "data-business-tour"?: string;
  tone?: "default" | "warm" | "accent" | "success" | "dark";
}

export function BusinessSurfaceCard({
  children,
  className,
  tone = "default",
  "data-business-tour": tourAnchor,
}: BusinessSurfaceCardProps) {
  return (
    <div
      data-business-tour={tourAnchor}
      className={cn(
        "rounded-[24px] border p-5 sm:p-6",
        tone === "default" && "border-[#ECE6DD] bg-white",
        tone === "warm" && "border-transparent bg-[#FFF4E0]",
        tone === "accent" && "border-transparent bg-[#E0F2FE]",
        tone === "success" && "border-transparent bg-[#E7F5EC]",
        tone === "dark" && "border-transparent bg-[#141210] text-white",
        className,
      )}
    >
      {children}
    </div>
  );
}
