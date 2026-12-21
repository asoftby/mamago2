import assert from "node:assert/strict";
import test from "node:test";
import { classifyPublication } from "./publicationClassification";
test("paid performance remains Event", () => assert.equal(classifyPublication({ title: "Спектакль", hasFixedSession: true, hasExternalTicketUrl: true }).type, "EVENT"));
test("regular subscription is Offer", () => assert.equal(classifyPublication({ title: "Абонемент на хоккей", hasExternalTicketUrl: true }).type, "OFFER"));
test("venue visit is Offer", () => assert.equal(classifyPublication({ title: "Посещение батутного центра" }).productType, "PLACE_VISIT"));
test("ticket URL alone does not classify", () => assert.equal(classifyPublication({ title: "Новогодние каникулы", hasExternalTicketUrl: true }).type, "REVIEW"));
test("a dated performance can advertise a subscription", () => assert.equal(classifyPublication({ title: "Спектакль", description: "Действует абонемент", hasFixedSession: true }).type, "EVENT"));
