import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ADMIN_FILTER_CATALOGS } from "@/lib/taxonomy/adminFilterCatalogs";
export default function AdminFiltersHubPage() {
  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="t-page text-gray-900">Фильтры</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {ADMIN_FILTER_CATALOGS.map((item) =>
          item.implemented ? (
            <Link key={item.id} href={item.href}>
              <Card className="h-full transition-shadow hover:shadow-md hover:border-gray-300">
                <CardHeader>
                  <CardTitle className="t-card">{item.title}</CardTitle>
                  <CardDescription className="text-sm">{item.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <span className="text-xs font-medium text-blue-600">Открыть →</span>
                </CardContent>
              </Card>
            </Link>
          ) : (
            <Card key={item.id} className="h-full opacity-55">
              <CardHeader>
                <CardTitle className="t-card">{item.title}</CardTitle>
                <CardDescription className="text-sm">{item.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <span className="text-xs font-medium text-gray-400">Скоро</span>
              </CardContent>
            </Card>
          ),
        )}
      </div>
    </div>
  );
}
