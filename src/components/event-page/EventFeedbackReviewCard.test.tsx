import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { EventFeedbackReviewCard } from "./EventFeedbackReviewCard";

for (const rating of [1, 2, 3, 4, 5]) {
  const html = renderToStaticMarkup(<EventFeedbackReviewCard text="<script>test</script>" date="9 дек. 2026" rating={rating} />);
  assert.ok(html.includes(`Оценка ${rating} из 5`));
  assert.ok(html.includes("Пользователь mamaGo"));
  assert.ok(html.includes("&lt;script&gt;test&lt;/script&gt;"));
  assert.ok(!html.includes("<script>"));
}
console.log("Event feedback review card tests passed");
