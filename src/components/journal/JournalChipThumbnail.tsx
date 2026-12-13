import Image from "next/image";
import { canOptimizeWithNextImage } from "@/lib/media/nextImagePolicy";

/** Use one small cached variant for both the mosaic and individual chips.
 * Keep external URLs on the existing direct-loading path. */
export function JournalChipThumbnail({ src }: { src: string }) {
  return <Image src={src} width={36} height={36}
    unoptimized={!(src.startsWith("/") && canOptimizeWithNextImage(src))}
    loading="lazy" alt="" className="size-full object-cover" />;
}
