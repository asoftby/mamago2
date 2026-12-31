import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildBusinessCabinetNavModel,
  isBusinessDashboardPath,
} from "./cabinetCrumbs";

describe("isBusinessDashboardPath", () => {
  it("matches host and prefix dashboard paths", () => {
    assert.equal(isBusinessDashboardPath("/dashboard"), true);
    assert.equal(isBusinessDashboardPath("/business/dashboard"), true);
    assert.equal(isBusinessDashboardPath("/business/dashboard/"), true);
    assert.equal(isBusinessDashboardPath("/settings"), false);
  });
});

describe("buildBusinessCabinetNavModel", () => {
  it("shows only Кабинет on dashboard without back", () => {
    const model = buildBusinessCabinetNavModel("/dashboard");
    assert.equal(model.showBack, false);
    assert.deepEqual(model.crumbs, [{ label: "Кабинет" }]);
  });

  it("builds nested settings crumbs on path-prefix routes", () => {
    const model = buildBusinessCabinetNavModel("/business/settings/company");
    assert.equal(model.showBack, true);
    assert.deepEqual(model.crumbs, [
      { label: "Кабинет", href: "/business/dashboard" },
      { label: "Настройки", href: "/business/settings" },
      { label: "Реквизиты" },
    ]);
  });

  it("builds nested billing crumbs on host-surface routes", () => {
    const model = buildBusinessCabinetNavModel("/billing/plan");
    assert.deepEqual(model.crumbs, [
      { label: "Кабинет", href: "/dashboard" },
      { label: "Тариф и оплата", href: "/billing" },
      { label: "Тариф" },
    ]);
  });

  it("skips dynamic ids for boost and submitted", () => {
    const boost = buildBusinessCabinetNavModel(
      "/business/events/clxxxxxxxxxxxxxxxxxx/boost",
    );
    assert.deepEqual(boost.crumbs, [
      { label: "Кабинет", href: "/business/dashboard" },
      { label: "События", href: "/business/events" },
      { label: "Boost" },
    ]);

    const submitted = buildBusinessCabinetNavModel(
      "/places/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/submitted",
    );
    assert.deepEqual(submitted.crumbs, [
      { label: "Кабинет", href: "/dashboard" },
      { label: "Места", href: "/places" },
      { label: "На модерации" },
    ]);
  });

  it("handles publications nested list", () => {
    const model = buildBusinessCabinetNavModel("/business/publications/events");
    assert.deepEqual(model.crumbs, [
      { label: "Кабинет", href: "/business/dashboard" },
      { label: "Публикации" },
      { label: "События" },
    ]);
  });

  it("links the list crumb on a card screen", () => {
    const model = buildBusinessCabinetNavModel("/business/direct/clxxxxxxxxxxxxxxxxxx");
    assert.deepEqual(model.crumbs.at(-1), { label: "Сообщения", href: "/business/direct" });
  });

  it("sends Back one level up", () => {
    const parent = (path: string) => buildBusinessCabinetNavModel(path).parentHref;
    assert.equal(parent("/business/reviews"), "/business/dashboard");
    assert.equal(parent("/business/settings/company"), "/business/settings");
    assert.equal(parent("/business/publications/events"), "/business/dashboard");
    assert.equal(parent("/business/direct/clxxxxxxxxxxxxxxxxxx"), "/business/direct");
    assert.equal(parent("/events/clxxxxxxxxxxxxxxxxxx/boost"), "/events");
    assert.equal(parent("/documents/acts"), "/dashboard");
  });
});
