import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { responsiveMediaImg } from "./responsiveMediaImg";
import { ArticleGallery } from "../../components/article/mvp/ArticleGallery";

const local = "/api/media/file/photo-01.webp";

const published = responsiveMediaImg(local, "100vw", true);
assert.match(published.srcSet ?? "", /_next\/image\?url=%2Fapi%2Fmedia%2Ffile%2Fphoto-01\.webp&w=828&q=75 828w/);
assert.equal(published.sizes, "100vw");

// Drafts and external URLs keep loading directly.
assert.deepEqual(responsiveMediaImg(local, "100vw", false), { src: local });
assert.deepEqual(responsiveMediaImg("https://example.org/a.jpg", "100vw", true), { src: "https://example.org/a.jpg" });
assert.deepEqual(responsiveMediaImg("//example.org/a.jpg", "100vw", true), { src: "//example.org/a.jpg" });

const images = [{ id: "a", url: local, alt: null, caption: null, width: 1080, height: 1080 }];
assert.ok(renderToStaticMarkup(<ArticleGallery images={images} optimizeImages />).includes("/_next/image?url="));
assert.ok(!renderToStaticMarkup(<ArticleGallery images={images} />).includes("/_next/image"));
console.log("responsiveMediaImg: ok");
