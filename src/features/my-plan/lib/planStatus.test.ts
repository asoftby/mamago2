import assert from "node:assert/strict";
import { planStatusOf } from "./planStatus";

const booking = (status: string) => ({ booking: { status }, activity: null }) as never;
assert.equal(planStatusOf(booking("NEW")), "wait");
assert.equal(planStatusOf(booking("CONFIRMED")), "ok");
assert.equal(planStatusOf(booking("REJECTED")), "todo");
assert.equal(planStatusOf(booking("EXPIRED")), "todo");
assert.equal(planStatusOf({ externalParticipation: { confirmed: true } } as never), "ok");
assert.equal(planStatusOf({ externalParticipation: { confirmed: false } } as never), "todo");
assert.equal(planStatusOf({ activity: { cta: { label: "Купить" } } } as never), "todo");
assert.equal(planStatusOf({ activity: null } as never), "plan");
console.log("planStatus: OK");
