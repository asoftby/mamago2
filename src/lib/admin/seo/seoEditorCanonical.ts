import { validateStoredCanonical } from "@/lib/seo/validateStoredCanonical";
import type { SeoPageEntityDiagnostics } from "@/lib/admin/seo/domain/types";

const DEFAULT_PUBLIC_BASE = "https://mamago.by";

/** База для абсолютных URL (совпадает с NEXT_PUBLIC_APP_URL на клиенте/сервере). */
export function resolveSeoPublicBase(): string {
  const raw =
    (typeof process !== "undefined" && process.env.NEXT_PUBLIC_APP_URL?.trim()) || "";
  return raw.replace(/\/$/, "") || DEFAULT_PUBLIC_BASE;
}

/** The server supplies the public URL so the browser uses the same runtime origin. */
export function resolveSeoEditorCanonical(
  diagnostics: SeoPageEntityDiagnostics | null | undefined,
  candidate: string | null | undefined,
) {
  const publicUrl = diagnostics?.absolutePublicUrl ?? null;
  const storedCanonical = publicUrl && diagnostics
    ? validateStoredCanonical({
        stored: candidate,
        publicBase: publicUrl,
        expectedPath: diagnostics.publicPath,
      })
    : null;
  return {
    effectiveUrl: storedCanonical ?? publicUrl,
    candidateIgnored: Boolean(candidate?.trim() && !storedCanonical),
  };
}
