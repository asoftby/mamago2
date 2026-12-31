import type { ReactNode } from "react";
import { buildSettingsHomeHref } from "@/lib/settings/registry";
import type { SettingsContext, SettingsSectionId } from "@/lib/settings/types";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { SettingsPageLayout } from "./SettingsPageLayout";
import { SettingsSectionNav } from "./SettingsSectionNav";
import { PageSlide } from "@/components/shared/PageSlide";

export function SettingsScaffold(props: {
  context: SettingsContext;
  title: string;
  children: ReactNode;
  maxWidthClassName?: string;
  currentSectionId?: SettingsSectionId | "home";
  showSectionNav?: boolean;
}) {
  const homeHref = buildSettingsHomeHref(props.context.surfaceScope);
  const sections = (
    <div className="space-y-6">
      {props.showSectionNav ? (
        <SettingsSectionNav
          context={props.context}
          currentSectionId={props.currentSectionId}
        />
      ) : null}
      {props.children}
    </div>
  );

  // Business settings belong to BusinessShell, not the public full-height
  // SettingsPageLayout. Back + crumbs live once in BusinessCabinetNav (shell);
  // do not render a second control here.
  if (props.context.surfaceScope === "BUSINESS") {
    return (
      <div className="space-y-6">
        <BusinessSectionHeader title={props.title} />
        <div className={`mx-auto ${props.maxWidthClassName ?? "max-w-2xl"}`}>
          {sections}
        </div>
      </div>
    );
  }

  const page = (
    <SettingsPageLayout
      title={props.title}
      maxWidthClassName={props.maxWidthClassName}
      backHref={props.currentSectionId === "home" ? (props.context.surfaceScope === "ADMIN" ? "/admin" : "/me") : homeHref}
      backLabel={props.currentSectionId === "home" && props.context.surfaceScope === "ADMIN" ? "Администраторская" : props.currentSectionId === "home" ? "К профилю" : "К настройкам"}
    >
      {sections}
    </SettingsPageLayout>
  );

  if (props.context.surfaceScope !== "USER") return page;
  return <PageSlide nested={props.currentSectionId !== "home"}>{page}</PageSlide>;
}
