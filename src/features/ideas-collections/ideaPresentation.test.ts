import assert from "node:assert/strict";
import test from "node:test";
import type { IdeaItem } from "@/app/(public)/me/ideas/types";
import { sortCollections, sortIdeas } from "./ideaPresentation";

const collections = [{ title: "Яхты", count: 1 }, { title: "Музеи", count: 5 }, { title: "Парки", count: 2 }];
const idea = (title: string, past = false) =>
  ({ ideaType: "ACTIVITY", activity: { title, temporalState: past ? "PAST" : "UPCOMING" } }) as unknown as IdeaItem;
const titles = (items: IdeaItem[]) => items.map((item) => item.activity.title);

test("collections sort by newest, name or size", () => {
  assert.deepEqual(sortCollections(collections, "new").map((c) => c.title), ["Парки", "Музеи", "Яхты"]);
  assert.deepEqual(sortCollections(collections, "az").map((c) => c.title), ["Музеи", "Парки", "Яхты"]);
  assert.deepEqual(sortCollections(collections, "big").map((c) => c.title), ["Музеи", "Парки", "Яхты"]);
});

test("ideas sort by name with past events last", () => {
  const ideas = [idea("Цирк"), idea("Балет"), idea("Аквапарк", true)];
  assert.deepEqual(titles(sortIdeas(ideas, "new")), ["Цирк", "Балет", "Аквапарк"]);
  assert.deepEqual(titles(sortIdeas(ideas, "az")), ["Балет", "Цирк", "Аквапарк"]);
});
