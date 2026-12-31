import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { getBrandingConfig } from "@/lib/branding";
import { BrandingForm } from "./BrandingForm";

export default async function AdminBrandingPage() {
  const branding = await getBrandingConfig();

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Оформление"
        backHref="/admin"
      />
      <BrandingForm initial={branding} />
    </div>
  );
}
