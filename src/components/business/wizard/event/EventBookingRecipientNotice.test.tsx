import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { EventBookingRecipientNotice } from "./EventBookingRecipientNotice";
import { needsEventBookingRecipient } from "@/lib/event/eventBookingRecipient";
import { resolveActivityBusinessIdForPatch } from "@/lib/auth/activityBusinessResolution";

const recipient = { name: "Театр", active: true, inCurrentCabinet: false };
const foreign = renderToStaticMarkup(<EventBookingRecipientNotice state={{ status: "ready", recipient }} />);
assert.match(foreign, /Получатель записей/);
assert.match(foreign, /Театр/);
assert.match(foreign, /а не в вашем/);
const own = renderToStaticMarkup(<EventBookingRecipientNotice state={{ status: "ready", recipient: { ...recipient, inCurrentCabinet: true } }} />);
assert.match(own, /в вашем разделе/);
assert.match(renderToStaticMarkup(<EventBookingRecipientNotice state={{ status: "ready", recipient: null }} />), /не подключён/);
assert.match(renderToStaticMarkup(<EventBookingRecipientNotice state={{ status: "error" }} />), /Не удалось определить/);
assert.equal(needsEventBookingRecipient({ participationMode: "time-slots", prebookMethod: "internal" }), true);
assert.equal(needsEventBookingRecipient({ participationMode: "prebook", prebookMethod: "internal" }), true);
assert.equal(needsEventBookingRecipient({ participationMode: "walk-in", prebookMethod: "internal" }), false);
// The same resolver backs the submitted PATCH Place and the wizard preview.
// A supplied Place is authoritative even when the editor did not change it.
assert.equal(resolveActivityBusinessIdForPatch({
  existingBusinessId: "legacy-recipient", authorBusinessId: "author",
  submittedPlace: { ownerBusinessId: "theatre" },
}), "legacy-recipient");
assert.equal(resolveActivityBusinessIdForPatch({
  existingBusinessId: null, authorBusinessId: "author",
  submittedPlace: { ownerBusinessId: "theatre" },
}), "author");
assert.equal(resolveActivityBusinessIdForPatch({
  existingBusinessId: "legacy-recipient", authorBusinessId: "author",
  submittedPlace: { ownerBusinessId: null },
}), "legacy-recipient");
assert.equal(resolveActivityBusinessIdForPatch({
  existingBusinessId: null, authorBusinessId: "author",
  submittedPlace: { ownerBusinessId: null },
}), "author");
assert.equal(resolveActivityBusinessIdForPatch({
  existingBusinessId: null, authorBusinessId: "author",
}), "author");
console.log("Event recipient notice regression: OK");
