import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { BookingParticipantsField } from "./BookingParticipantsField";
import type { EventSeatMode } from "@/lib/booking/eventSeatPolicy";

function render(mode: EventSeatMode, authenticated: boolean) {
  return renderToStaticMarkup(<BookingParticipantsField
    value={{ adults: 3, profileChildIds: [], manual: [{ key: "test", age: "6", name: "Тест" }] }}
    onChange={() => {}} profile={authenticated ? [{ id: "c1", name: "Степан", age: 7 }] : []} seatMode={mode}
  />);
}

for (const authenticated of [false, true]) {
  const html = render("CHILDREN", authenticated);
  assert.match(html, /Кто идёт/);
  assert.match(html, /\+ Ребёнок/);
  assert.match(html, /Возраст ребёнка/);
  assert.doesNotMatch(html, /Взрослые|Больше взрослых|Меньше взрослых|сопровождающие/);
  for (const mode of ["ALL", "ADULTS", "SEPARATE"] as const) {
    assert.match(render(mode, authenticated), /Больше взрослых/);
  }
}
console.log("Children-only booking renders no adults counter: PASS");
