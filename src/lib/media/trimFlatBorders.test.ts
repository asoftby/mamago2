import assert from "node:assert/strict";
import sharp from "sharp";
import { acceptFlatBorderBox, trimFlatBorders } from "./trimFlatBorders";

/** Noisy "poster" block so the trim stops exactly at its edges. */
async function posterBlock(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  for (let i = 0; i < data.length; i++) data[i] = (i * 37) % 200;
  return sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

async function onCanvas(
  canvas: { width: number; height: number; background: string },
  block: { width: number; height: number; left: number; top: number },
  format: "png" | "jpeg" = "png",
): Promise<Buffer> {
  const image = sharp({ create: { ...canvas, channels: 3, background: canvas.background } })
    .composite([{ input: await posterBlock(block.width, block.height), left: block.left, top: block.top }]);
  return format === "jpeg" ? image.jpeg({ quality: 92 }).toBuffer() : image.png().toBuffer();
}

async function main() {
  // Story-format poster: 9:16 white canvas, poster in the middle (the real
  // «Музей изобретений Леонардо» case was 1080×1920 → 1080×1390).
  const story = await onCanvas({ width: 216, height: 384, background: "#ffffff" }, { width: 216, height: 278, left: 0, top: 53 });
  const trimmedStory = await trimFlatBorders(story);
  assert.equal(trimmedStory.trimmed, true);
  const storyMeta = await sharp(trimmedStory.buffer).metadata();
  assert.deepEqual([storyMeta.width, storyMeta.height], [216, 278]);

  // Black letterbox in a JPEG is trimmed too (threshold absorbs JPEG noise).
  const letterbox = await onCanvas({ width: 300, height: 400, background: "#000000" }, { width: 300, height: 300, left: 0, top: 50 }, "jpeg");
  const trimmedLetterbox = await trimFlatBorders(letterbox);
  assert.equal(trimmedLetterbox.trimmed, true);
  const letterboxMeta = await sharp(trimmedLetterbox.buffer).metadata();
  assert.ok(Math.abs((letterboxMeta.height ?? 0) - 300) <= 2, `height ${letterboxMeta.height}`);
  assert.equal(letterboxMeta.width, 300);

  // Small object on a big white background is a photo: left alone.
  const product = await onCanvas({ width: 400, height: 400, background: "#ffffff" }, { width: 120, height: 120, left: 140, top: 140 });
  const productResult = await trimFlatBorders(product);
  assert.equal(productResult.trimmed, false);
  assert.equal(productResult.buffer, product);

  // A thin margin (< 5% of each axis) is not worth re-encoding.
  const thin = await onCanvas({ width: 400, height: 400, background: "#ffffff" }, { width: 392, height: 392, left: 4, top: 4 });
  assert.equal((await trimFlatBorders(thin)).trimmed, false);

  // Edge-to-edge poster: unchanged, same buffer.
  const full = await posterBlock(200, 300);
  const fullResult = await trimFlatBorders(full);
  assert.equal(fullResult.trimmed, false);
  assert.equal(fullResult.buffer, full);

  // Logos with transparency are never trimmed.
  const logo = await sharp({ create: { width: 200, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await posterBlock(200, 150), left: 0, top: 75 }])
    .png()
    .toBuffer();
  assert.equal((await trimFlatBorders(logo)).trimmed, false);

  // Garbage never throws.
  const garbage = Buffer.from("not an image");
  const garbageResult = await trimFlatBorders(garbage);
  assert.equal(garbageResult.trimmed, false);
  assert.equal(garbageResult.buffer, garbage);

  // Pure decision rule.
  const base = { left: 0, top: 0, sourceWidth: 1000, sourceHeight: 1000 };
  assert.equal(acceptFlatBorderBox({ ...base, top: 130, width: 1000, height: 720 }), true);
  assert.equal(acceptFlatBorderBox({ ...base, width: 980, height: 980 }), false);
  assert.equal(acceptFlatBorderBox({ ...base, width: 1000, height: 400 }), false);
  assert.equal(acceptFlatBorderBox({ ...base, top: 500, width: 1000, height: 600 }), false);

  console.log("trimFlatBorders: all assertions passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
