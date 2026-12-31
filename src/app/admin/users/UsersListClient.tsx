"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { ChevronRight, Send } from "@/components/icons/solar";
import { Role, UserStatus } from "@/types/admin";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FilterSelect } from "@/components/ui/filter-select";
import { Badge } from "@/components/ui/badge";
import { TableContainer } from "@/components/ui/table";
import {
  DataCardList,
  DataCard,
  DataCardHeader,
  DataCardBody,
  DataCardRow,
} from "@/components/ui/data-card-list";
import { formatDistanceToNow } from "date-fns";
import { ru } from "date-fns/locale";

interface User {
  id: string;
  email: string;
  phoneE164: string | null;
  telegramId: string | null;
  telegramUsername: string | null;
  role: Role;
  status: UserStatus;
  lastLoginAt: Date | null;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  createdAt: Date;
}

interface UsersResponse {
  users: User[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const STATUS_COLORS: Record<UserStatus, string> = {
  PENDING_ACTIVATION: "bg-sky-100 text-sky-800",
  ACTIVE: "bg-green-100 text-green-800",
  LIMITED: "bg-yellow-100 text-yellow-800",
  SUSPENDED: "bg-orange-100 text-orange-800",
  BANNED: "bg-red-100 text-red-800",
};

const STATUS_LABELS: Record<UserStatus, string> = {
  PENDING_ACTIVATION: "Ожидает активации",
  ACTIVE: "Активен",
  LIMITED: "Ограничен",
  SUSPENDED: "Приостановлен",
  BANNED: "Заблокирован",
};

const ROLE_COLORS: Record<Role, string> = {
  USER: "bg-gray-100 text-gray-800",
  BUSINESS_OWNER: "bg-blue-100 text-blue-800",
  MODERATOR: "bg-purple-100 text-purple-800",
  ADMIN: "bg-red-100 text-red-800",
};

const ROLE_LABELS: Record<Role, string> = {
  USER: "Пользователь",
  BUSINESS_OWNER: "Бизнес",
  MODERATOR: "Модератор",
  ADMIN: "Админ",
};

function TelegramStatusCell({ user }: { user: User }) {
  const isConnected = Boolean(user.telegramId);

  if (user.telegramUsername) {
    return (
      <Badge variant="outline" className="inline-flex items-center gap-1.5 border-sky-200 bg-sky-50 text-sky-700">
        <Send className="h-3 w-3" />
        <span>@{user.telegramUsername}</span>
      </Badge>
    );
  }

  if (isConnected) {
    return (
      <Badge variant="outline" className="inline-flex items-center gap-1.5 border-sky-200 bg-sky-50 text-sky-700">
        <Send className="h-3 w-3" />
        <span>Подключен</span>
      </Badge>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-gray-400">
      <Send className="h-3.5 w-3.5" />
      <span>Не подключен</span>
    </span>
  );
}

export function UsersListClient() {
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<UsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        q: query,
        page: page.toString(),
        limit: "20",
      });

      if (roleFilter !== "all") {
        params.set("role", roleFilter);
      }
      if (statusFilter !== "all") {
        params.set("status", statusFilter);
      }

      console.log("Fetching users with params:", params.toString());
      const res = await fetch(`/api/admin/users?${params}`);
      console.log("Response status:", res.status);
      
      if (res.status === 401) {
        throw new Error("Необходима авторизация. Войдите как администратор или модератор.");
      }
      
      if (res.status === 403) {
        throw new Error("Недостаточно прав. Требуется роль ADMIN или MODERATOR.");
      }
      
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to fetch users");
      }

      const result = await res.json();
      console.log("API Response:", result);
      console.log("Users count:", result.users?.length);
      console.log("Data structure:", {
        hasUsers: !!result.users,
        usersIsArray: Array.isArray(result.users),
        usersLength: result.users?.length,
        total: result.total,
      });
      setData(result);
    } catch (error: unknown) {
      console.error("Error fetching users:", error);
      setError(
        error instanceof Error ? error.message : "Не удалось загрузить пользователей",
      );
    } finally {
      setLoading(false);
    }
  }, [page, query, roleFilter, statusFilter]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const handleSearch = (value: string) => {
    setQuery(value);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {/* Error display */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-2 gap-3 md:flex md:items-center">
        <div className="col-span-2 md:flex-1 md:max-w-md">
          <Input
            placeholder="Поиск по email или телефону..."
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
          />
        </div>

        <FilterSelect
          value={roleFilter}
          placeholder="Все роли"
          className="w-full md:w-[180px]"
          options={[
            { value: "all", label: "Все роли" },
            { value: "USER", label: "Пользователь" },
            { value: "BUSINESS_OWNER", label: "Бизнес" },
            { value: "MODERATOR", label: "Модератор" },
            { value: "ADMIN", label: "Админ" },
          ]}
          onChange={(v) => {
            setRoleFilter(v);
            setPage(1);
          }}
        />

        <FilterSelect
          value={statusFilter}
          placeholder="Все статусы"
          className="w-full md:w-[180px]"
          options={[
            { value: "all", label: "Все статусы" },
            { value: "PENDING_ACTIVATION", label: "Ожидает активации" },
            { value: "ACTIVE", label: "Активен" },
            { value: "LIMITED", label: "Ограничен" },
            { value: "SUSPENDED", label: "Приостановлен" },
            { value: "BANNED", label: "Заблокирован" },
          ]}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
        />
      </div>

      {/* Table */}
      {loading ? (
        <div className="text-center py-8 text-gray-500">Загрузка...</div>
      ) : !data || data.users.length === 0 ? (
        <div className="text-center py-8 text-gray-500">Пользователи не найдены</div>
      ) : (
        <>
          {/* Desktop: table */}
          <div className="hidden md:block border rounded-lg overflow-hidden">
            <TableContainer minWidthClassName="min-w-[860px]" scrollLabel="Список пользователей, прокручивается по горизонтали">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Email</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Телефон</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Telegram</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Роль</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Статус</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Последний вход</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Регистрация</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {data.users.map((user) => (
                    <tr key={user.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-sm">
                        <div className="flex items-center gap-2">
                          {user.email}
                          {user.emailVerifiedAt && (
                            <span className="text-green-600" title="Email подтвержден">✓</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {user.phoneE164 ? (
                          <div className="flex items-center gap-2">
                            {user.phoneE164}
                            {user.phoneVerifiedAt && (
                              <span className="text-green-600" title="Телефон подтвержден">✓</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <TelegramStatusCell user={user} />
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <Badge className={ROLE_COLORS[user.role]}>
                          {ROLE_LABELS[user.role]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <Badge className={STATUS_COLORS[user.status]}>
                          {STATUS_LABELS[user.status]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {user.lastLoginAt
                          ? formatDistanceToNow(new Date(user.lastLoginAt), {
                              addSuffix: true,
                              locale: ru,
                            })
                          : "Никогда"}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {formatDistanceToNow(new Date(user.createdAt), {
                          addSuffix: true,
                          locale: ru,
                        })}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <Link href={`/admin/users/${user.id}`}>
                          <Button variant="ghost" size="sm">
                            Открыть
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableContainer>
          </div>

          {/* Mobile: cards — same data, same handlers */}
          <DataCardList>
            {data.users.map((user) => (
              <Link
                key={user.id}
                href={`/admin/users/${user.id}`}
                className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                aria-label={`Открыть пользователя ${user.email}`}
              >
                <DataCard className="transition-colors hover:bg-gray-50 active:bg-gray-100">
                  <DataCardHeader
                    title={
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{user.email}</span>
                        {user.emailVerifiedAt && (
                          <span className="shrink-0 text-green-600" title="Email подтвержден">✓</span>
                        )}
                        <ChevronRight
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-gray-400"
                        />
                      </span>
                    }
                    badge={<Badge className={STATUS_COLORS[user.status]}>{STATUS_LABELS[user.status]}</Badge>}
                  />
                  <DataCardBody>
                    <DataCardRow label="Роль" value={<Badge className={ROLE_COLORS[user.role]}>{ROLE_LABELS[user.role]}</Badge>} />
                    <DataCardRow
                      label="Телефон"
                      value={
                        user.phoneE164 ? (
                          <span className="inline-flex items-center gap-1.5">
                            {user.phoneE164}
                            {user.phoneVerifiedAt && (
                              <span className="text-green-600" title="Телефон подтвержден">✓</span>
                            )}
                          </span>
                        ) : null
                      }
                    />
                    <DataCardRow
                      label="Telegram"
                      value={user.telegramId ? <TelegramStatusCell user={user} /> : null}
                    />
                    <DataCardRow
                      label="Последний вход"
                      value={
                        user.lastLoginAt
                          ? formatDistanceToNow(new Date(user.lastLoginAt), { addSuffix: true, locale: ru })
                          : "Никогда"
                      }
                    />
                    <DataCardRow
                      label="Регистрация"
                      value={formatDistanceToNow(new Date(user.createdAt), { addSuffix: true, locale: ru })}
                    />
                  </DataCardBody>
                </DataCard>
              </Link>
            ))}
          </DataCardList>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between">
              <div className="text-sm text-gray-600">
                Показано {data.users.length} из {data.total}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Назад
                </Button>
                <div className="flex items-center gap-2 px-3">
                  Страница {page} из {data.totalPages}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === data.totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Вперед
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
