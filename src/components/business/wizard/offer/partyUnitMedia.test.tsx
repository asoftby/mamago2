import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions[".css"] = () => {};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PartyUnitMediaEditor } = require("./components/PartyUnitMediaEditor") as typeof import("./components/PartyUnitMediaEditor");

const render = (initial: { coverImage: string | null; galleryImages: string[]; videoUrls: string[] }, required: boolean) =>
  renderToStaticMarkup(createElement(PartyUnitMediaEditor, { unitId: "u1", unitName: "Большой зал", initial, required }));

const empty = render({ coverImage: null, galleryImages: [], videoUrls: [] }, true);
assert.ok(empty.includes("Фото и видео зала «Большой зал»"));
assert.ok(empty.includes("Добавьте обложку зала"));
assert.ok(empty.includes("Ссылка на видео 1"));
const filled = render({ coverImage: "/api/media/file/h.jpg", galleryImages: [], videoUrls: ["https://vimeo.com/1"] }, true);
assert.ok(!filled.includes("Добавьте обложку зала"));
assert.ok(filled.includes("YouTube или Instagram"));
assert.ok(!render({ coverImage: null, galleryImages: [], videoUrls: [] }, false).includes("Добавьте обложку зала"));
console.log("partyUnitMedia: ok");
