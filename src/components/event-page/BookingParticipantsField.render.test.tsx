import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { BookingParticipantsField } from "./BookingParticipantsField";
import type { EventSeatMode } from "@/lib/booking/eventSeatPolicy";

function render(mode: EventSeatMode, authenticated: boolean) {
  return renderToStaticMarkup(<BookingParticipantsField
    value={{ adults: 3, profileChildIds: [], manual: [{ key: "test", age: "6", name: "Тест" }] }}
    onChange={() => {}} isAuthenticated={authenticated} seatMode={mode}
  />);
}

for (const authenticated of [false, true]) {
  const html = render("CHILDREN", authenticated);
  assert.match(html, /Кого записываем/);
  assert.match(html, /Добавить ребёнка/);
  assert.match(html, /Возраст ребёнка/);
  assert.doesNotMatch(html, /Взрослые|Больше взрослых|Меньше взрослых|сопровождающие/);
  for (const mode of ["ALL", "ADULTS", "SEPARATE"] as const) {
    assert.match(render(mode, authenticated), /Больше взрослых/);
  }
}
console.log("Children-only booking renders no adults counter: PASS");
