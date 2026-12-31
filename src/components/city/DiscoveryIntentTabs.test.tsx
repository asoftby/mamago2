/**
 * Нет React test harness в репозитории (нет testing-library/jsdom) — новый
 * тестовый стек не подключаем. Вместо этого статически рендерим компонент
 * через `react-dom/server` (уже используется приложением, ничего нового не
 * добавляет) и проверяем итоговую HTML-разметку строковыми проверками.
 */
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { DiscoveryIntentTabs } from "./DiscoveryIntentTabs";
import { DISCOVERY_INTENT_CONFIG } from "@/lib/discovery/discoveryIntentConfig";

function findEnclosingTag(html: string, marker: string): "link" | "disabled" {
  const markerIdx = html.indexOf(marker);
  assert.ok(markerIdx !== -1, `marker not found in markup: ${marker}`);
  const lastAnchor = html.lastIndexOf("<a ", markerIdx);
  const lastDisabledSpan = html.lastIndexOf('<span role="link"', markerIdx);
  assert.ok(lastAnchor !== -1 || lastDisabledSpan !== -1, `no enclosing tag found for: ${marker}`);
  return lastDisabledSpan > lastAnchor ? "disabled" : "link";
}

function assertVariantMarkup(html: string, currentIntent: "classes" | null) {
  // 1. kuda остаётся ссылкой с href.
  assert.equal(findEnclosingTag(html, 'alt="Куда пойти"'), "link");
  assert.ok(html.includes('href="/minsk/events"'), "kuda must keep its href");
  assert.equal(findEnclosingTag(html, 'alt="Журнал"'), "link");
  assert.ok(html.includes('href="/minsk/blog"'), "journal must link to the city blog");
  assert.ok(
    html.indexOf('alt="Куда пойти"') < html.indexOf('alt="Журнал"') &&
      html.indexOf('alt="Журнал"') < html.indexOf('alt="Занятия"'),
    "journal must follow kuda and precede classes",
  );

  // 2. classes/birthday открыты в релизе 2.0; routes не входит в primary navigation.
  for (const [label, href] of [["Занятия", "/minsk/classes"], ["Праздники", "/minsk/birthday"]]) {
    assert.equal(findEnclosingTag(html, `alt="${label}"`), "link", `${label} must be a link`);
    assert.ok(html.includes(`href="${href}"`), `${label} must keep its href`);
  }
  assert.ok(!html.includes('alt="Маршруты"'), "routes must not render in primary navigation");
  assert.ok(!html.includes('href="/minsk/routes"'));
  assert.equal(html.split('aria-disabled="true"').length - 1, 0);
  assert.equal(html.split(">Скоро<").length - 1, 0);
}

for (const variant of ["airbnb", "default"] as const) {
  // 5. Конфигурация, а не slug-хардкод, определяет состояние.
  assert.equal(DISCOVERY_INTENT_CONFIG.kuda.navigationEnabled, true);
  assert.equal(DISCOVERY_INTENT_CONFIG.classes.navigationEnabled, true);
  assert.equal(DISCOVERY_INTENT_CONFIG.birthday.navigationEnabled, true);
  assert.equal(DISCOVERY_INTENT_CONFIG.routes.navigationEnabled, false);

  // 6. Оба визуальных варианта не падают при рендере.
  const html = renderToStaticMarkup(
    <DiscoveryIntentTabs city="minsk" currentIntent={null} variant={variant} />,
  );
  assertVariantMarkup(html, null);

  const htmlWithActiveDisabled = renderToStaticMarkup(
    <DiscoveryIntentTabs city="minsk" currentIntent="classes" variant={variant} />,
  );
  assertVariantMarkup(htmlWithActiveDisabled, "classes");
}

function findEnclosingTagByText(html: string, label: string): "link" | "disabled" {
  const marker = `>${label}<`;
  const markerIdx = html.indexOf(marker);
  assert.ok(markerIdx !== -1, `label not found in markup: ${label}`);
  const lastAnchor = html.lastIndexOf("<a ", markerIdx);
  const lastDisabledSpan = html.lastIndexOf('<span role="link"', markerIdx);
  assert.ok(lastAnchor !== -1 || lastDisabledSpan !== -1, `no enclosing tag found for: ${label}`);
  return lastDisabledSpan > lastAnchor ? "disabled" : "link";
}

function assertCompactMarkup(html: string, currentIntent: "classes" | null) {
  // 1. kuda остаётся ссылкой с href.
  assert.equal(findEnclosingTagByText(html, "Куда пойти"), "link");
  assert.ok(html.includes('href="/minsk/events"'), "kuda must keep its href");
  assert.equal(findEnclosingTagByText(html, "Журнал"), "link");
  assert.ok(html.includes('href="/minsk/blog"'), "journal must link to the city blog");

  // 2. classes/birthday без href; routes отсутствует в primary navigation.
  for (const label of ["Занятия", "Праздники"]) {
    assert.equal(findEnclosingTagByText(html, label), "link", `${label} must be a link`);
  }
  assert.ok(!html.includes(">Маршруты<"), "routes must not render in compact primary navigation");
  assert.ok(!html.includes('href="/minsk/routes"'));
}

for (const currentIntent of [null, "classes"] as const) {
  const html = renderToStaticMarkup(
    <DiscoveryIntentTabs
      city="minsk"
      currentIntent={currentIntent}
      variant="airbnb"
      density="compact"
    />,
  );
  assertCompactMarkup(html, currentIntent);
}

console.log("DiscoveryIntentTabs.test.tsx: OK");
