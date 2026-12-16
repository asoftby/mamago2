import { getImageProps } from "next/image";
import { canOptimizeWithNextImage } from "@/lib/media/nextImagePolicy";

/** Only site-relative media: external URLs keep loading directly. */
export function isOptimizableLocalImage(src: string): boolean {
  return src.startsWith("/") && canOptimizeWithNextImage(src);
}

/**
 * `src`/`srcSet`/`sizes` for a plain <img> that keeps its own layout.
 * The optimizer fetches without cookies, so use this on published pages only:
 * a draft's private media would come back as a broken image.
 */
export function responsiveMediaImg(src: string, sizes: string, enabled: boolean) {
  if (!enabled || !isOptimizableLocalImage(src)) return { src };
  const { props } = getImageProps({ src, alt: "", fill: true, sizes });
  return { src: props.src, srcSet: props.srcSet, sizes: props.sizes };
}
