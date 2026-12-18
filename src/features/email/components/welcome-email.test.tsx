import assert from "node:assert/strict";
import * as React from "react";
import { render } from "@react-email/render";
import { test } from "node:test";
import Welcome from "../../../../emails/mamago-welcome";

test("welcome renders public features and keeps the supplied app origin", async () => {
  const url = "https://dev.mamago.by/minsk";
  const html = await render(<Welcome ctaUrl={url} />);
  assert.ok(html.includes('href="' + url + '"'));
  assert.match(html, /Откройте раздел «Куда пойти»/);
  assert.match(html, /Мой план/);
  assert.match(html, /предварительная запись/);
  assert.doesNotMatch(html, /занятия|праздники|demo-token/i);
});
