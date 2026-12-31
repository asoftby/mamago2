import assert from "node:assert/strict";
import test from "node:test";
import { buildAdminCrumbs } from "./adminCrumbs";

test("admin crumbs come from the menu", () => {
  assert.equal(buildAdminCrumbs("/admin"), null);
  assert.deepEqual(buildAdminCrumbs("/admin/b2b/partners"), {
    crumbs: [{ label: "Клиенты" }, { label: "Бизнесы" }],
    parent: { label: "Сегодня", href: "/admin" },
  });
  assert.deepEqual(buildAdminCrumbs("/admin/billing/seller")?.crumbs, [{ label: "Настройки" }, { label: "Наши реквизиты" }]);
});

test("cards and nested screens lead back to their list", () => {
  const id = "cmy1gjowr000dwsareepchltu";
  assert.deepEqual(buildAdminCrumbs(`/admin/b2b/partners/${id}`, "ИП Шаповалов"), {
    crumbs: [{ label: "Клиенты" }, { label: "Бизнесы", href: "/admin/b2b/partners" }, { label: "ИП Шаповалов" }],
    parent: { label: "Бизнесы", href: "/admin/b2b/partners" },
  });
  assert.deepEqual(buildAdminCrumbs(`/admin/businesses/${id}/commercial`, "ИП Шаповалов")?.parent, {
    label: "ИП Шаповалов",
    href: `/admin/b2b/partners/${id}`,
  });
  assert.deepEqual(buildAdminCrumbs(`/admin/users/${id}`)?.parent, { label: "Пользователи", href: "/admin/users" });
});
