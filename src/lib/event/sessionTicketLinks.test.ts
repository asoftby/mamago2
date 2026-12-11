import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { extractScheduleOccurrences } from "./materializeScheduleSessions";
import { collectSessionTicketLinkErrors, hasCompleteSessionTicketLinks } from "./sessionTicketLinks";
import { normalizeSessionTicketUrl } from "./sessionTicketUrl";
import { resolveSessionPurchaseUrl } from "./resolveSessionPurchaseUrl";
import { hydrateLegacySessionTicketLinks } from "./hydrateLegacySessionTicketLinks";
import { eventSessionTicketLinksMatchSchedule } from "@/lib/business/syncEventActivitySessions";
import { buildEventPageDataFromPrismaActivity, type ActivityForEventPageInput } from "./buildEventPageDataFromPrisma";
import { getDefaultFormData } from "@/components/business/wizard/event/defaults";
import { validateStep } from "@/components/business/wizard/event/validation";
import type { EventScheduleItem } from "@/components/admin/event-schedule/types";

const general = "https://tickets.example/general";
const individual = "https://tickets.example/session";
const series = "https://tickets.example/series";
const item: EventScheduleItem = {
  id: "a", date: "2026-12-09", allDay: false, isMultiDay: false,
  startTime: "10:00", endTime: "11:00", recurringEnabled: true,
  recurrenceInterval: 1, recurrenceUnit: "day", recurrenceUntil: "2026-12-12",
};

test("safe absolute external URL; signed URL preserved without rewriting", () => {
  for (const raw of ["javascript:alert(1)", "//example.com", "data:text/html,test", "https://", "https://user:pass@example.com", "https://example.com/a b", "https://example.com/\nabc", "https://example.com/\\abc", "x".repeat(4097), 42]) {
    assert.equal(normalizeSessionTicketUrl(raw), undefined, String(raw));
  }
  assert.equal(normalizeSessionTicketUrl(" https://example.com/p?sig=a%2Bb&x=1 "), "https://example.com/p?sig=a%2Bb&x=1");
  assert.equal(normalizeSessionTicketUrl("http://example.com"), "http://example.com");
});

test("series and explicit per-date overrides including clear and windowed expansion", () => {
  const schedule = { scheduleItems: [{ ...item, buyUrl: series, buyUrlOverrides: [
    { date: "2026-12-10", buyUrl: individual }, { date: "2026-12-11", buyUrl: null },
  ] }] };
  const full = extractScheduleOccurrences(schedule);
  assert.deepEqual(full.map((o) => o.buyUrl), [series, individual, null, series]);
  assert.deepEqual(extractScheduleOccurrences(schedule, { from: "2026-12-10", to: "2026-12-11" }), full.slice(1,3));
  assert.deepEqual(collectSessionTicketLinkErrors(schedule), []);
  assert.equal(hasCompleteSessionTicketLinks(schedule), false);
  assert.equal(hasCompleteSessionTicketLinks({scheduleItems: [{...item, buyUrl: series}]}), true);
  assert.equal(hasCompleteSessionTicketLinks({scheduleItems: [item]}), false);
  assert.equal(hasCompleteSessionTicketLinks({scheduleItems: [{...item, date: null, buyUrl: series}]}), false);
});

test("invalid draft does not clear stored metadata; explicit null does", () => {
  const base = { ...item, recurringEnabled: false };
  assert.equal(extractScheduleOccurrences({scheduleItems:[base]})[0].buyUrl, undefined);
  assert.equal(extractScheduleOccurrences({scheduleItems:[{...base, buyUrl:"https://"}]})[0].buyUrl, undefined);
  assert.equal(extractScheduleOccurrences({scheduleItems:[{...base, buyUrl:null}]})[0].buyUrl, null);
  const rows = [{startsAt:new Date("2026-12-09T07:00:00Z"), buyUrl: individual}];
  const before = new Date("2026-12-09T06:59:59Z");
  assert.equal(eventSessionTicketLinksMatchSchedule({scheduleItems:[base]}, rows, before), true);
  assert.equal(eventSessionTicketLinksMatchSchedule({scheduleItems:[{...base, buyUrl:individual}]}, rows, before), true);
  assert.equal(eventSessionTicketLinksMatchSchedule({scheduleItems:[{...base, buyUrl:null}]}, rows, before), false);
  assert.equal(eventSessionTicketLinksMatchSchedule({scheduleItems:[{...base, buyUrl:series}]}, rows, before), false);
});

test("a series URL change ignores an active session at its start but still detects future mismatches", () => {
  const schedule = { scheduleItems: [{ ...item, recurrenceUntil: "2026-12-10", buyUrl: series }] };
  const now = new Date("2026-12-09T07:00:00Z");
  const started = { startsAt: now, buyUrl: individual };
  const upcoming = { startsAt: new Date("2026-12-10T07:00:00Z"), buyUrl: series };

  assert.equal(eventSessionTicketLinksMatchSchedule(schedule, [started, upcoming], now), true);
  assert.equal(eventSessionTicketLinksMatchSchedule(schedule, [started, { ...upcoming, buyUrl: individual }], now), false);
  assert.equal(eventSessionTicketLinksMatchSchedule(schedule, [upcoming], now), false);
  assert.equal(eventSessionTicketLinksMatchSchedule(schedule, [{ ...started, withdrawnAt: now }, upcoming], now), false);
});

test("validation rejects unsafe, duplicate-date, non-occurrence and conflicting URLs", () => {
  assert.notEqual(collectSessionTicketLinkErrors({scheduleItems:[{...item,buyUrl:"javascript:alert(1)"}]}).length, 0);
  assert.notEqual(collectSessionTicketLinkErrors({scheduleItems:[{...item,buyUrlOverrides:[{date:"2026-12-13", buyUrl:individual}]}]}).length, 0);
  assert.notEqual(collectSessionTicketLinkErrors({scheduleItems:[{...item,buyUrlOverrides:[{date:"2026-12-10", buyUrl:individual},{date:"2026-12-10",buyUrl:series}]}]}).length, 0);
  const conflicting = {scheduleItems:[{...item,buyUrl:individual},{...item,id:"b",buyUrl:series}]};
  assert.notEqual(collectSessionTicketLinkErrors(conflicting).length, 0);
  assert.equal(extractScheduleOccurrences(conflicting)[0].buyUrl, undefined);
});

test("legacy manual takeover links remain on exact dates; imported rows and explicit clears untouched", () => {
  const rows = [
    {startsAt: "2026-12-09T07:00:00Z", buyUrl: individual, source: null},
    {startsAt: "2026-12-10T07:00:00Z", buyUrl: series, source: "abws"},
    {startsAt: "2026-12-11T07:00:00Z", buyUrl: series, source: null, withdrawnAt:"2026-12-01T00:00:00Z"},
  ];
  const hydrated = hydrateLegacySessionTicketLinks([item], rows);
  assert.deepEqual(hydrated[0].buyUrlOverrides,[{date:"2026-12-09",buyUrl:individual}]);
  assert.equal(hydrated[0].buyUrl,null);
  assert.equal(hydrateLegacySessionTicketLinks([{...item,buyUrl:null}],rows)[0].buyUrlOverrides,undefined);
  assert.equal(hydrateLegacySessionTicketLinks([{...item,recurringEnabled:false}],rows)[0].buyUrl,individual);
});

test("public CTA honors selected session, fallback, sale closure and ABWS attribution", () => {
  assert.equal(resolveSessionPurchaseUrl({purchaseUrl:individual},general),individual);
  assert.equal(resolveSessionPurchaseUrl({},general),general);
  assert.equal(resolveSessionPurchaseUrl({purchaseUrl:"javascript:alert(1)"},general),general);
  assert.equal(resolveSessionPurchaseUrl({purchaseClosed:true,purchaseUrl:individual},general),undefined);
  const abws = new URL(resolveSessionPurchaseUrl({purchaseUrl:"https://saleframe.24afisha.by/?sid=42&distributor_company_id=550"},general)!);
  assert.equal(abws.searchParams.get("sid"),"42");
  assert.equal(abws.searchParams.get("lang"),"ru");
  assert.deepEqual(abws.searchParams.getAll("distributor_company_id"),["550"]);
});

test("public projection uses DB session links only in external ticket mode", () => {
  const activity = {
    id:"event",title:"Event",shortDesc:"Event description",description:null,format:"OFFLINE",
    ageTags:[],agePolicy:"UNKNOWN",priceText:null,priceFrom:null,currency:"BYN",priceDetails:null,
    images:[],place:null,venue:null,eventCategory:null,coverImageUrl:null,
    sessions:[
      {id:"a",startsAt:new Date("2027-01-01T07:00:00Z"),buyUrl:individual},
      {id:"b",startsAt:new Date("2027-01-01T09:00:00Z"),buyUrl:series,isSaleOpen:false},
      {id:"c",startsAt:new Date("2027-01-01T11:00:00Z"),buyUrl:series,withdrawnAt:new Date()},
    ],
    scheduleJson:{participationMode:"external-link",ticketLink:general},
  } as unknown as ActivityForEventPageInput;
  const data = buildEventPageDataFromPrismaActivity(activity);
  assert.equal(data.cta.purchaseUrl,general);
  assert.equal(data.sessions.length,2);
  assert.equal(data.sessions[0].purchaseUrl,individual);
  assert.equal(data.sessions[1].purchaseClosed,true);
  assert.equal(data.sessions[1].purchaseUrl,undefined);
  const withoutMaterializedSessions = buildEventPageDataFromPrismaActivity({ ...activity, sessions: [] });
  assert.equal(withoutMaterializedSessions.cta.purchaseUrl, general);
  for (const scheduleJson of [
    { participationMode: "external-link", ticketLink: general },
    { participationMode: "prebook", prebookMethod: "link", prebookUrl: general },
  ]) {
    const withdrawn = buildEventPageDataFromPrismaActivity({
      ...activity, scheduleJson, sessions: [], externalPurchaseClosed: true,
    });
    assert.equal(withdrawn.cta.purchaseUrl, undefined);
    assert.equal(withdrawn.resolvedCta?.externalTarget, undefined);
    assert.equal(withdrawn.resolvedCta?.availability, "UNAVAILABLE");
  }
  const walkIn = buildEventPageDataFromPrismaActivity({...activity,scheduleJson:{participationMode:"walk-in"}});
  assert.equal(walkIn.sessions[0].purchaseUrl,undefined);
  assert.equal(walkIn.sessions[1].purchaseClosed,undefined);
});

test("wizard allows no general link only when every session has a valid URL", () => {
  const base = { ...getDefaultFormData(), pricingMode: "free" as const, participationMode: "external-link" as const, ticketLink: "" };
  assert.equal(validateStep(6, { ...base, scheduleItems: [{ ...item, buyUrl: series }] }).isValid, true);
  assert.equal(validateStep(6, { ...base, scheduleItems: [item] }).isValid, false);
  assert.equal(validateStep(6, { ...base, ticketLink: general, scheduleItems: [item] }).isValid, true);
  assert.equal(validateStep(6, { ...base, ticketLink: "javascript:alert(1)", scheduleItems: [item] }).isValid, false);
});

test("public loader retains the individual ticket URL from the DB session", () => {
  const loader = readFileSync(new URL("./loadPublicActivityForCityPage.ts", import.meta.url), "utf8");
  assert.match(loader, /sessions: activity\.sessions\.map\(\(s\) => \([\s\S]*?buyUrl: s\.buyUrl/);
});
