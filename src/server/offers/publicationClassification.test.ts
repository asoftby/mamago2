import assert from "node:assert/strict";
import test from "node:test";
import { classifyPublication } from "./publicationClassification";
test("paid performance remains Event", () => assert.equal(classifyPublication({ title: "Спектакль", hasFixedSession: true, hasExternalTicketUrl: true }).type, "EVENT"));
test("regular subscription is Offer", () => assert.equal(classifyPublication({ title: "Абонемент на хоккей", hasExternalTicketUrl: true }).type, "OFFER"));
test("venue visit is Offer", () => assert.equal(classifyPublication({ title: "Посещение батутного центра" }).productType, "PLACE_VISIT"));
test("ticket URL alone does not classify", () => assert.equal(classifyPublication({ title: "Новогодние каникулы", hasExternalTicketUrl: true }).type, "REVIEW"));
test("a dated performance can advertise a subscription", () => assert.equal(classifyPublication({ title: "Спектакль", description: "Действует абонемент", hasFixedSession: true }).type, "EVENT"));

const blocks = (input: Parameters<typeof classifyPublication>[0]) => {
  const result = classifyPublication(input);
  return result.type === "OFFER" && result.confidence === "HIGH";
};
test("an ordinary dated event is never blocked by its description", () => {
  for (const description of [
    "После встречи можно купить абонемент", "У нас проходят регулярные занятия", "Приглашаем на курс занятий со скидкой",
    "Мы занимаемся организацией праздников. Организация праздника в подарок", "Входной билет в игровой центр оплачивается отдельно",
  ]) {
    for (const title of ["Встреча с писателем", "Новогодняя ёлка", "Открытый урок по танцам", "Семейный выходной"]) {
      assert.equal(blocks({ title, description, hasFixedSession: true }), false, title + ": " + description);
      assert.equal(blocks({ title, description }), false, title + " without a date: " + description);
    }
  }
});
test("a service named in the title is still stopped", () => {
  for (const title of ["Абонемент на плавание", "Организация детского праздника", "Посещение батутного центра"]) {
    assert.equal(blocks({ title, hasFixedSession: true }), true, title);
  }
});
