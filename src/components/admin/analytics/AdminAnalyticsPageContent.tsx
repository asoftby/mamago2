"use client";

import { useState } from "react";
import type { FilterSelectOption } from "@/components/ui/filter-select";
import type { AnalyticsProductKpis, AnalyticsOverviewFilters } from "@/lib/analytics/adminOverviewTypes";
import { AdminAnalyticsFilters } from "./AdminAnalyticsFilters";
import { AdminAnalyticsTabs } from "./AdminAnalyticsTabs";
import { AdminAnalyticsTrackingFixNotice } from "./AdminAnalyticsTrackingFixNotice";

const DEFAULT_FILTERS: AnalyticsOverviewFilters = {
  dateRange: "30d",
  entity: "all",
  vertical: "all",
  city: "",
  segment: "",
  childAgeBand: "",
};

export function AdminAnalyticsPageContent({ cityOptions, productKpis }: { cityOptions: FilterSelectOption[]; productKpis: AnalyticsProductKpis }) {
  const [filters, setFilters] =
    useState<AnalyticsOverviewFilters>(DEFAULT_FILTERS);

  return (
    <div className="space-y-6">
      <AdminAnalyticsFilters value={filters} onChange={setFilters} cityOptions={cityOptions} />
      <AdminAnalyticsTrackingFixNotice dateRange={filters.dateRange} />
      <AdminAnalyticsTabs analyticsFilters={filters} productKpis={productKpis} />
    </div>
  );
}
