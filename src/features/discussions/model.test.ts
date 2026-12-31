import assert from "node:assert/strict";
import { test } from "node:test";
import { findPath, findStopWord, hasContacts, questionExample, sortComments, type Comment } from "./model";

const c = (id: string, over: Partial<Comment> = {}): Comment => ({
  id, name: "А Б", time: "1 дн.", text: id, hearts: 0, status: "published", replies: [], ...over,
});

test("цепочка до комментария", () => {
  const tree = [c("a", { replies: [c("a.0", { replies: [c("a.0.0")] })] })];
  assert.deepEqual(findPath(tree, "a.0.0")?.map((x) => x.id), ["a", "a.0", "a.0.0"]);
  assert.equal(findPath(tree, "нет"), null);
});

test("свои на проверке сверху, дальше по сердечкам или свежести", () => {
  const list = [c("old", { time: "2 нед.", hearts: 9 }), c("fresh", { hearts: 1 }), c("mine", { status: "pending" })];
  assert.deepEqual(sortComments(list, "useful").map((x) => x.id), ["mine", "old", "fresh"]);
  assert.deepEqual(sortComments(list, "new").map((x) => x.id), ["mine", "fresh", "old"]);
});

test("телефоны, ссылки и стоп-слова", () => {
  assert.ok(hasContacts("звоните +375 29 000-00-00"));
  assert.ok(!hasContacts("Нам было 2 и 3 месяца"));
  assert.equal(findStopWord("тут и д и о т ы на кассе", ["идиот"]), "идиот");
  assert.equal(findStopWord("всё хорошо", ["идиот"]), undefined);
});

test("пример вопроса под тему страницы", () => {
  assert.equal(questionExample("publication", "Как провести зимние выходные Для родителей"), "куда пойти, если на улице холодно?");
  assert.equal(questionExample("place", "Лагерь «Сосны»"), "что взять ребёнку с собой на смену?");
  assert.equal(questionExample("publication", "Персонажи и сезоны"), "а вы уже пробовали?");
  assert.equal(questionExample("place", "Лесная поляна"), "где оставить коляску?");
});
