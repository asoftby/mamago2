import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PlanPanelErrorBoundary, PlanPanelLoadFailure, PlanPanelLoading } from "./PlanPanelRecovery";

const close = () => undefined;
const loading = renderToStaticMarkup(createElement(PlanPanelLoading, { onClose: close }));
assert.match(loading, /role="status"/);
assert.match(loading, /Закрыть/);
const failure = renderToStaticMarkup(createElement(PlanPanelLoadFailure, { onClose: close }));
assert.match(failure, /role="alert"/);
assert.match(failure, /Закрыть/);
assert.match(failure, /Обновить страницу/);

const child = createElement("span", null, "panel");
const boundary = new PlanPanelErrorBoundary({ onClose: close, children: child });
assert.equal(boundary.render(), child);
boundary.state = PlanPanelErrorBoundary.getDerivedStateFromError();
assert.match(renderToStaticMarkup(boundary.render()), /Не удалось загрузить/);

const overlay = readFileSync("src/features/my-plan/components/MyPlanOverlay.tsx", "utf8");
assert.match(overlay, /<ResponsiveOverlay[\s\S]*<PlanPanelErrorBoundary[\s\S]*<Suspense[\s\S]*<MyPlanPanelContent[\s\S]*<\/Suspense>[\s\S]*<\/PlanPanelErrorBoundary>[\s\S]*<\/ResponsiveOverlay>/);
console.log("PlanPanelRecovery: fallback, error boundary and local overlay wiring OK");
