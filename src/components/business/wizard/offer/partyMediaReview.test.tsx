import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDefaultFormData } from "./defaults";
import { PARTY_COVER_REQUIRED_ERROR } from "@/lib/offers/partyOfferMedia";
import type { OfferFormData } from "./types";

// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions[".css"] = () => {};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { validateForSubmit } = require("./validation") as typeof import("./validation");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Step8Review } = require("./steps/Step8Review") as typeof import("./steps/Step8Review");

function offer(patch: Partial<OfferFormData>): OfferFormData {
  return { ...getDefaultFormData("place-id"), offerWizardType: "SINGLE", title: "Праздник", ...patch };
}

// Party: no cover → submit blocked and the review says exactly what is missing.
const noCover = offer({ productType: "PARTY_SERVICE", coverImage: null });
const validation = validateForSubmit(noCover, "v2");
assert.equal(validation.isComplete, false);
assert.ok(validation.errors.includes(PARTY_COVER_REQUIRED_ERROR));
const review = renderToStaticMarkup(createElement(Step8Review, {
  data: noCover, isSubmitting: false, onGoToStep: () => undefined, validation, variant: "v2",
}));
assert.ok(review.includes("Обложка предложения"));
// Recommendations are shown and never turn into errors.
assert.ok(review.includes("Рекомендации (не мешают отправке)"));
const withCover = offer({ productType: "PARTY_SERVICE", coverImage: "/api/media/file/a.jpg", gallery: [] });
assert.ok(!validateForSubmit(withCover, "v2").errors.some((error) => error.includes("галере") || error.includes("видео")));

// Classes keep their copy and get no party recommendations.
const classOffer = offer({ productType: "ONE_TIME_ACTIVITY", coverImage: null });
const classValidation = validateForSubmit(classOffer, "v2");
assert.ok(classValidation.errors.includes("Не заполнено: Фото обложки"));
const classReview = renderToStaticMarkup(createElement(Step8Review, {
  data: classOffer, isSubmitting: false, onGoToStep: () => undefined, validation: classValidation, variant: "v2",
}));
assert.ok(!classReview.includes("Рекомендации (не мешают отправке)"));
assert.ok(!classReview.includes("Обложка предложения"));

// «Что дальше»: the same three steps as after submit, without promising publication; classes have their own.
assert.ok(review.includes("Что дальше"));
for (const title of ["Модерация", "Заявки", "Даты и записи"]) assert.ok(review.includes(title), title);
assert.ok(review.includes("До проверки родители его не видят"));
assert.ok(classReview.includes("Что дальше"));
assert.ok(!classReview.includes("Даты и записи"));

console.log("partyMediaReview: ok");
