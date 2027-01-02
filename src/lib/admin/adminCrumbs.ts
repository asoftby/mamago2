import { ADMIN_SIDEBAR_CONFIG } from "@/lib/admin/adminSidebarConfig";

export type AdminCrumb = { label: string; href?: string };

type MenuNode = { label: string; href?: string; children?: readonly MenuNode[]; matchers?: readonly { value: string }[] };
type Section = { prefix: string; href: string; trail: string[] };

/** Разделы берём из меню: второго списка названий не заводим. */
function collect(nodes: readonly MenuNode[], groups: string[]): Section[] {
  return nodes.flatMap((node) =>
    node.children
      ? collect(node.children, [...groups, node.label])
      : (node.matchers ?? []).map((matcher) => ({ prefix: matcher.value, href: node.href!, trail: [...groups, node.label] })),
  );
}

const SECTIONS: Section[] = [
  ...collect(ADMIN_SIDEBAR_CONFIG as readonly MenuNode[], []),
  // Экраны вне меню.
  { prefix: "/admin/profile", href: "/admin/profile", trail: ["Профиль"] },
  { prefix: "/admin/settings", href: "/admin/settings", trail: ["Настройки аккаунта"] },
  { prefix: "/admin/notifications", href: "/admin/notifications", trail: ["Уведомления"] },
];

/** Вложенные экраны раздела. Идентификаторы и прочее в крошки не выводим. */
const TAIL_LABELS: Record<string, string> = {
  new: "Новый",
  edit: "Редактирование",
  revisions: "Правки",
  preview: "Просмотр",
  redirects: "Редиректы",
  schema: "Разметка",
  "assign-owner": "Владелец",
  "assign-business": "Бизнес",
  commercial: "Коммерция",
  billing: "Биллинг",
  funnel: "Воронка",
  clients: "Клиенты",
};

const within = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** Крошки админки по адресу; на главной их нет. */
export function buildAdminCrumbs(pathname: string, cardTitle?: string | null) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/admin") return null;

  // Коммерция и биллинг бизнеса лежат по своему адресу, но это часть карточки бизнеса.
  const business = path.match(/^\/admin\/businesses\/([^/]+)/);
  const effective = business ? `/admin/b2b/partners/${business[1]}${path.slice(business[0].length)}` : path;

  const section = SECTIONS.filter((item) => within(effective, item.prefix))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0];
  const home = { label: "Сегодня", href: "/admin" };
  if (!section) return { crumbs: [home] as AdminCrumb[], parent: home };

  const tail = effective.slice(section.prefix.length).split("/").filter(Boolean);
  const crumbs: AdminCrumb[] = section.trail.map((label, index) =>
    index === section.trail.length - 1 && tail.length > 0 ? { label, href: section.href } : { label },
  );

  const isCard = tail.length > 0 && !TAIL_LABELS[tail[0]!];
  if (isCard && cardTitle) {
    const href = business ? `${section.href}/${business[1]}` : `${section.href}/${tail[0]}`;
    crumbs.push(tail.length > 1 ? { label: cardTitle, href } : { label: cardTitle });
  }
  for (const segment of tail) {
    if (TAIL_LABELS[segment]) crumbs.push({ label: TAIL_LABELS[segment] });
  }

  // Шаг вверх: ближайшая ссылка перед текущим экраном.
  const up = [...crumbs.slice(0, -1), ...(crumbs.at(-1)?.href ? [crumbs.at(-1)!] : [])].reverse().find((crumb) => crumb.href);
  return { crumbs, parent: up ? { label: up.label, href: up.href! } : home };
}
