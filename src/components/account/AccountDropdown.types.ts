import type { ReactNode } from "react";
import type { AccountDropdownContentProps } from "@/components/account/AccountDropdownContent";

export type AccountDropdownModel = AccountDropdownContentProps;

export type AccountDropdownProps = AccountDropdownModel & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  narrow: boolean;
  trigger: ReactNode;
};
