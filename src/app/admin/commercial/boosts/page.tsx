import Link from "next/link";
import { redirect } from "next/navigation";
import { Calendar, Building2, Zap, History } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/server";
import { adminPath } from "@/lib/routing/surface";
import { getModerationFilterCities } from "@/lib/admin/moderationAdminQueries";
import { getAdminBoostRegistry, parseBoostRegistryFilters } from "@/server/services/promotion/adminBoostRegistry.service";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminPagination } from "@/components/admin/AdminPagination";
import { CommercialKpiCard } from "@/components/admin/commercial/CommercialKpiCard";
import { TableContainer } from "@/components/ui/table";
import { DataCardList, DataCard, DataCardHeader, DataCardBody, DataCardRow, DataCardActions } from "@/components/ui/data-card-list";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

const basePath = adminPath("/commercial/boosts");
const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Minsk", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const statusLabels = { active: "Активное", completed: "Завершено", scheduled: "Запланировано" } as const;
const kindLabels = { free: "Бесплатное", paid: "Платное", legacy: "Историческое / не определено" } as const;
const statusClasses = { active: "bg-green-50 text-green-800", completed: "bg-gray-100 text-gray-700", scheduled: "bg-blue-50 text-blue-800" } as const;
const selectClass = "h-10 w-full min-w-0 rounded-md border border-input bg-white px-2 text-sm text-gray-900";
type Registry = Awaited<ReturnType<typeof getAdminBoostRegistry>>;
type Row = Registry["rows"][number];

function StatusBadge({ status }: { status: Row["status"] }) {
  return <span className={"inline-flex rounded-full px-2 py-1 text-xs font-medium " + statusClasses[status]}>{statusLabels[status]}</span>;
}

function PublicationLink({ row, returnTo }: { row: Row; returnTo: string }) {
  if (!row.publication) return <span>Не определена</span>;
  const type = row.publication.type === "EVENT" ? "event" : "offer";
  return <Link className="font-medium break-words hover:underline" prefetch={false}
    href={"/editor/" + type + "/" + encodeURIComponent(row.publication.id) + "/edit?returnTo=" + encodeURIComponent(returnTo)}>
    {row.publication.title}
  </Link>;
}

function BusinessLink({ row }: { row: Row }) {
  return row.businessId && row.businessName
    ? <Link className="break-words hover:underline" prefetch={false} href={adminPath("/b2b/partners/" + encodeURIComponent(row.businessId))}>{row.businessName}</Link>
    : <span>Не определён</span>;
}

function Availability({ row }: { row: Row }) {
  return <span className={row.available === false ? "text-amber-800" : "text-gray-600"}>
    {row.available === null ? "Не определена" : row.available ? "Допущена к выдаче" : "Недоступна в выдаче"}
  </span>;
}

function MetricDetails({ metrics }: { metrics: NonNullable<Registry["detail"]>["metrics"] }) {
  if (!metrics) return <p className="text-sm text-gray-500">Нет доступного интервала для расчёта.</p>;
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
    {[
      ["Показы карточки", metrics.views], ["Открытия", metrics.opens], ["Сохранения", metrics.saves],
      ["Добавления в план", metrics.planAdds], ["Нажатия CTA", metrics.ctaClicks],
    ].map(([label, value]) => <div key={label} className="min-w-0 rounded-md border border-gray-200 p-3">
      <dt className="text-xs text-gray-500">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
    </div>)}
  </dl>;
}

export default async function AdminBoostRegistryPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");
  const filters = parseBoostRegistryFilters(await searchParams);
  let registry: Registry;
  let cities: Awaited<ReturnType<typeof getModerationFilterCities>>;
  try {
    [registry, cities] = await Promise.all([getAdminBoostRegistry(user.role, filters), getModerationFilterCities()]);
  } catch (error) {
    console.error("[admin boost registry] failed", error);
    return <div className="space-y-4 p-4 sm:p-6">
      <AdminPageHeader title="Продвижение" subtitle="Активность Boost" />
      <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">Не удалось загрузить данные. Попробуйте обновить страницу.</p>
    </div>;
  }
  const { summary, revenue, rows, pagination, detail } = registry;
  const params = {
    status: filters.status, kind: filters.kind, target: filters.target, period: filters.period,
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.businessId ? { businessId: filters.businessId } : {}),
    ...(filters.cityId ? { cityId: filters.cityId } : {}),
  };
  function href(changes: Record<string, string> = {}, keepPage = true) {
    const query = new URLSearchParams({ ...params, ...(keepPage && pagination.page > 1 ? { page: String(pagination.page) } : {}), ...changes });
    for (const [key, value] of query.entries()) if (!value) query.delete(key);
    return basePath + "?" + query.toString();
  }
  const returnTo = href();
  const cityNames = new Map(cities.map(city => [city.id, city.name]));
  const cityName = (row: Row) => row.publication?.cityId ? cityNames.get(row.publication.cityId) ?? "Не определён" : "Не указан";
  const detailRow = detail && rows.find(row => row.id === detail.id);

  return <div className="space-y-5 p-4 sm:p-6">
    <AdminPageHeader title="Продвижение" subtitle="Реестр Boost — активность, история и состояние публикаций" />
    <section aria-label="Общая активность Boost" className="space-y-2">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CommercialKpiCard icon={Zap} label="Активные сейчас" value={summary.active} context="По сроку действия" />
        <CommercialKpiCard icon={Building2} label="Бизнесы с активным Boost" value={summary.activeBusinesses} context="Уникальные" />
        <CommercialKpiCard icon={History} label="Активации за 30 дней" value={summary.started} context={"Бесплатных: " + summary.free + " · платных: " + summary.paid + " · иных: " + summary.legacy} />
        <CommercialKpiCard icon={Calendar} label="Бизнесы за 30 дней" value={summary.businesses} context="Уникальные участники" />
      </div>
      <p className="text-xs text-gray-500">Общая сводка не зависит от фильтров. Срок действия Boost не гарантирует показ или позицию. </p>
      <h2 className="font-semibold">Денежные покупки Boost за 30 дней, BYN</h2>
      <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-3">
        <div><dt>Списано</dt><dd>{revenue.debited}</dd></div>
        <div><dt>Возвращено</dt><dd>{revenue.returned}</dd></div>
        <div><dt>Ожидает подтверждения</dt><dd>{revenue.pending}</dd></div>
        <div><dt>Нужна проверка</dt><dd>{revenue.blocked}</dd></div>
        <div><dt>Подтверждённые списания до возвратов</dt><dd>{revenue.gross}</dd></div>
        <div><dt>Подтверждено после возвратов</dt><dd>{revenue.confirmed}</dd></div>
      </dl>
      <p className="text-xs text-gray-500">Учитываются покупки с системным контролем исполнения по дате начала. Подтверждение основано на периодических проверках доступности, а не на непрерывном наблюдении. Это техническая сводка, не бухгалтерское признание выручки. Бесплатные и бонусные периоды исключены.</p>
    </section>

    <form method="get" action={basePath} className="space-y-3 rounded-lg border border-gray-200 bg-white p-3 sm:p-4">
      {filters.businessId && <div className="flex flex-wrap items-center gap-2 text-sm">
        <input type="hidden" name="businessId" value={filters.businessId} />
        <span>Выбран конкретный бизнес</span>
        <Link prefetch={false} href={href({ businessId: "" }, false)} className="underline">Снять фильтр</Link>
      </div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label className="space-y-1 text-sm"><span>Поиск</span><Input name="q" maxLength={100} defaultValue={filters.q} placeholder="Бизнес или публикация" /></label>
        <label className="space-y-1 text-sm"><span>Статус</span><select name="status" defaultValue={filters.status} className={selectClass}>
          <option value="active">Активные</option><option value="completed">Завершённые</option><option value="scheduled">Запланированные</option><option value="all">Все</option>
        </select></label>
        <label className="space-y-1 text-sm"><span>Тип продвижения</span><select name="kind" defaultValue={filters.kind} className={selectClass}>
          <option value="all">Все</option><option value="free">Бесплатное</option><option value="paid">Платное</option><option value="legacy">Историческое / не определено</option>
        </select></label>
        <label className="space-y-1 text-sm"><span>Публикация</span><select name="target" defaultValue={filters.target} className={selectClass}>
          <option value="all">Все</option><option value="event">События</option><option value="offer">Предложения</option>
        </select></label>
        <label className="space-y-1 text-sm"><span>Дата начала</span><select name="period" defaultValue={filters.period} className={selectClass}>
          <option value="all">За всё время</option><option value="7">Не ранее 7 дней назад</option><option value="30">Не ранее 30 дней назад</option><option value="90">Не ранее 90 дней назад</option>
        </select></label>
        <label className="space-y-1 text-sm"><span>Город публикации</span><select name="cityId" defaultValue={filters.cityId} className={selectClass}>
          <option value="">Все города</option>{cities.map(city => <option key={city.id} value={city.id}>{city.name}</option>)}
          {filters.cityId && !cityNames.has(filters.cityId) && <option value={filters.cityId}>Неизвестный город</option>}
        </select></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Применить</Button><Button asChild variant="outline"><Link href={basePath}>Сбросить</Link></Button>
      </div>
    </form>

    {detailRow && detail && <section aria-label="Активность публикации" className="space-y-3 rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="font-semibold">{detailRow.publication?.title ?? "Публикация"}</h2><p className="text-sm text-gray-500">Активность за период Boost. Органические действия включены; это не атрибуция рекламы.</p></div>
        <Link href={returnTo} prefetch={false} className="text-sm underline">Закрыть</Link>
      </div>
      <p className="text-xs text-gray-500">{dateFormatter.format(detailRow.startAt)} — {dateFormatter.format(detailRow.endAt)} (Минск)</p>
      {detailRow.debit && <div className="space-y-1 text-sm">
        <h3 className="font-medium">Списание и последние 20 возвратов</h3>
        <p>{dateFormatter.format(detailRow.debit.at)} · Списано {detailRow.debit.amount} BYN</p>
        {detail.refunds.map(refund => <p key={refund.id}>{dateFormatter.format(refund.at)} · Возвращено {refund.amount} BYN</p>)}
      </div>}
      <MetricDetails metrics={detail.metrics} />
    </section>}

    <p className="text-xs text-gray-500">Доступность публикации проверяется на текущий момент, а не за исторический период. Время — Минск.</p>
    {rows.length ? <>
      <div className="hidden overflow-hidden rounded-lg border border-gray-200 md:block">
        <TableContainer minWidthClassName="min-w-[900px]" scrollLabel="Реестр продвижений, горизонтальная прокрутка">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left"><tr>
              {["Публикация", "Бизнес", "Продвижение", "Срок действия", "Доступность сейчас", "Активность"].map(label => <th key={label} scope="col" className="px-3 py-3 font-medium text-gray-600">{label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-gray-200">{rows.map(row => <tr key={row.id} className="align-top">
              <td className="max-w-[260px] px-3 py-3"><PublicationLink row={row} returnTo={returnTo} /><p className="mt-1 text-xs text-gray-500">{row.publication?.type === "EVENT" ? "Событие" : row.publication?.type === "OFFER" ? "Предложение" : "Не определена"} · {cityName(row)}</p></td>
              <td className="max-w-[200px] px-3 py-3"><BusinessLink row={row} />{row.businessId && <p className="mt-1"><Link prefetch={false} href={href({ businessId: row.businessId }, false)} className="text-xs text-gray-500 underline">Только этот бизнес</Link></p>}</td>
              <td className="px-3 py-3"><StatusBadge status={row.status} /><p className="mt-1 text-xs text-gray-600">{kindLabels[row.kind]}</p>{row.debit && <p>Списано {row.debit.amount} BYN</p>}</td>
              <td className="whitespace-nowrap px-3 py-3 text-gray-700"><div>{dateFormatter.format(row.startAt)}</div><div>{dateFormatter.format(row.endAt)}</div></td>
              <td className="px-3 py-3"><Availability row={row} /></td>
              <td className="px-3 py-3"><Link prefetch={false} href={href({ detail: row.id })} className="underline">Подробности</Link></td>
            </tr>)}</tbody>
          </table>
        </TableContainer>
      </div>
      <DataCardList>{rows.map(row => <DataCard key={row.id}>
        <DataCardHeader title={<PublicationLink row={row} returnTo={returnTo} />} badge={<StatusBadge status={row.status} />} subtitle={kindLabels[row.kind]} />
        <DataCardBody>
          <DataCardRow label="Бизнес" value={<BusinessLink row={row} />} />
          <DataCardRow label="Город" value={cityName(row)} />
          {row.debit && <DataCardRow label="Списано" value={row.debit.amount + " BYN"} />}
          <DataCardRow label="Начало" value={dateFormatter.format(row.startAt)} />
          <DataCardRow label="Окончание" value={dateFormatter.format(row.endAt)} />
          <DataCardRow label="Доступность" value={<Availability row={row} />} />
        </DataCardBody>
        <DataCardActions>
          <Button asChild variant="outline" size="sm"><Link prefetch={false} href={href({ detail: row.id })}>Подробности</Link></Button>
          {row.businessId && <Button asChild variant="ghost" size="sm"><Link prefetch={false} href={href({ businessId: row.businessId }, false)}>Только этот бизнес</Link></Button>}
        </DataCardActions>
      </DataCard>)}</DataCardList>
    </> : <p className="rounded-lg border border-gray-200 p-6 text-center text-sm text-gray-500">Продвижения не найдены.</p>}
    <AdminPagination {...pagination} basePath={basePath} params={params} />
  </div>;
}
