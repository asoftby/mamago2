/**
 * Trim flat single-colour padding around an uploaded poster.
 *
 * Organisers often upload a poster saved in "story" format: a 1080×1920
 * canvas with the real poster in the middle and plain white (or black)
 * bands above and below. Listings frame posters by their stored ratio
 * (see `resolvePosterFrame`), so such a file is cropped to 2:3 from the top
 * and the card starts with an empty band that merges with the page.
 *
 * We remove that padding once, at upload time, so the stored image and its
 * width/height describe the poster itself. Guards keep the trim away from
 * ordinary photos and logos:
 * - images with real transparency are left alone (logos, stickers);
 *   an alpha channel that is fully opaque (common in PNG exports) is fine;
 * - the band must be noticeable (≥ MIN_TRIM_SHARE of one axis);
 * - at least MIN_KEEP_SHARE of each axis must remain (a small object on a
 *   big white background is a photo, not a padded poster).
 */
import sharp from "sharp";

/** Max colour distance from the corner pixel still treated as "background". */
export const FLAT_BORDER_THRESHOLD = 16;
/** Removed bands must cover at least this share of the width or height. */
export const MIN_TRIM_SHARE = 0.05;
/** Each axis must keep at least this share of the original size. */
export const MIN_KEEP_SHARE = 0.5;

export type FlatBorderBox = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Oriented (EXIF-applied) size of the source image. */
  sourceWidth: number;
  sourceHeight: number;
};

export type TrimFlatBordersResult =
  | { trimmed: false; buffer: Buffer }
  | { trimmed: true; buffer: Buffer; box: FlatBorderBox };

async function hasTransparency(input: Buffer): Promise<boolean> {
  const stats = await sharp(input, { failOn: "none" }).stats();
  const alpha = stats.channels[stats.channels.length - 1];
  return !alpha || alpha.min < 255;
}

/** Pure decision used by `trimFlatBorders`; exported for tests. */
export function acceptFlatBorderBox(box: FlatBorderBox): boolean {
  const { left, top, width, height, sourceWidth, sourceHeight } = box;
  if (sourceWidth <= 0 || sourceHeight <= 0 || width <= 0 || height <= 0) return false;
  if (left < 0 || top < 0 || left + width > sourceWidth || top + height > sourceHeight) return false;
  const removedX = 1 - width / sourceWidth;
  const removedY = 1 - height / sourceHeight;
  if (removedX < MIN_TRIM_SHARE && removedY < MIN_TRIM_SHARE) return false;
  return width / sourceWidth >= MIN_KEEP_SHARE && height / sourceHeight >= MIN_KEEP_SHARE;
}

/**
 * Returns the input unchanged unless it has flat padding worth removing; then
 * returns a lossless PNG of the trimmed, EXIF-oriented image. Never throws:
 * on any decode problem the original buffer goes on to the normal pipeline.
 */
export async function trimFlatBorders(input: Buffer): Promise<TrimFlatBordersResult> {
  try {
    const meta = await sharp(input, { failOn: "none" }).metadata();
    if (meta.hasAlpha && (await hasTransparency(input))) return { trimmed: false, buffer: input };

    const oriented = await sharp(input, { failOn: "none" })
      .rotate()
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width: sourceWidth, height: sourceHeight, channels } = oriented.info;
    const raw = { width: sourceWidth, height: sourceHeight, channels };

    const probe = await sharp(oriented.data, { raw })
      .trim({ threshold: FLAT_BORDER_THRESHOLD })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const box: FlatBorderBox = {
      left: 0 - (probe.info.trimOffsetLeft ?? 0),
      top: 0 - (probe.info.trimOffsetTop ?? 0),
      width: probe.info.width,
      height: probe.info.height,
      sourceWidth,
      sourceHeight,
    };
    if (!acceptFlatBorderBox(box)) return { trimmed: false, buffer: input };

    const buffer = await sharp(probe.data, {
      raw: { width: box.width, height: box.height, channels: probe.info.channels },
    })
      .png({ compressionLevel: 1 })
      .toBuffer();
    return { trimmed: true, buffer, box };
  } catch {
    return { trimmed: false, buffer: input };
  }
}
