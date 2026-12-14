import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { IndexationSettingsClient } from "@/components/admin/seo/IndexationSettingsClient";
import { getSitemapRobotsData } from "@/lib/admin/seo/data/seoAdminData";

export default async function AdminSeoIndexationSettingsPage() {
  const data = await getSitemapRobotsData();
  const publicBase = getCanonicalPublicAppUrl();
  return (
    <IndexationSettingsClient
      robots={data.robots}
      sitemapUrl={`${publicBase}${data.status.sitemapUrl}`}
      robotsTxtUrl={`${publicBase}/robots.txt`}
    />
  );
}
