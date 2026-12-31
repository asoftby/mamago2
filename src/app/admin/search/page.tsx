"use client";

import { AdminStats } from "@/components/admin/AdminStats";

import { useEffect, useState } from "react";
import { SearchLayout } from "@/components/admin/search/SearchLayout";
import { Search } from "@/components/icons/solar";
import { TableContainer } from "@/components/ui/table";

interface OverviewData {
  windowDays: number;
  stats: {
    totalQueries: number;
    uniqueQueries: number;
    zeroResultQueries: number;
  };
  popularQueries: Array<{
    query: string;
    count: number;
    lastSearched: string;
  }>;
}

export default function SearchOverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadOverview();
  }, []);

  async function loadOverview() {
    try {
      const response = await fetch("/api/admin/search/overview");
      const result = await response.json();
      if (result.success) {
        setData(result.data);
      }
    } catch (error) {
      console.error("Failed to load search overview:", error);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <SearchLayout>
        <div className="text-center py-12">
          <p className="text-gray-500">Загрузка...</p>
        </div>
      </SearchLayout>
    );
  }

  if (!data) {
    return (
      <SearchLayout>
        <div className="text-center py-12">
          <p className="text-red-600">Не удалось загрузить данные</p>
        </div>
      </SearchLayout>
    );
  }

  const stats = [
    {
      id: "total-queries",
      label: `Запросов за ${data.windowDays} дней`,
      value: data.stats.totalQueries.toLocaleString("ru-RU"),
    },
    {
      id: "unique-queries",
      label: "Уникальных запросов",
      value: data.stats.uniqueQueries.toLocaleString("ru-RU"),
    },
    {
      id: "zero-results",
      label: "Запросов без результата",
      value: data.stats.zeroResultQueries.toLocaleString("ru-RU"),
    },
  ];

  return (
    <SearchLayout>
      <div className="space-y-4">
        <AdminStats items={stats.map(({ label, value }) => ({ label, value }))} />

        {/* Popular Queries Table — real SearchQueryLog GROUP BY, no fabricated CTR/status */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="px-6 py-5 border-b border-gray-200">
            <h2 className="t-section text-gray-900">
              Популярные запросы
            </h2>
            <p className="text-sm text-gray-600 mt-1">
              Самые частые запросы за последние {data.windowDays} дней
            </p>
          </div>

          {data.popularQueries.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-gray-500">
                За последние {data.windowDays} дней запросов ещё не было
              </p>
            </div>
          ) : (
            <TableContainer
              minWidthClassName="min-w-[480px]"
              scrollLabel="Популярные поисковые запросы, прокручивается по горизонтали"
            >
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Запрос
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Количество
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Последний раз
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {data.popularQueries.map((item) => (
                    <tr
                      key={item.query}
                      className="hover:bg-gray-50 transition-colors"
                    >
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <Search className="w-4 h-4 text-gray-400 mr-3" />
                          <span className="text-sm font-medium text-gray-900">
                            {item.query}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="text-sm text-gray-900">
                          {item.count.toLocaleString("ru-RU")}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="text-sm text-gray-500">
                          {new Date(item.lastSearched).toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk",
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableContainer>
          )}
        </div>
      </div>
    </SearchLayout>
  );
}
