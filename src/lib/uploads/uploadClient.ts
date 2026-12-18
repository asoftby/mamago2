import { convertHeicFileToJpegIfNeeded } from "./heicConversion";
import { normalizeUploadResponse } from "./normalizeUploadResponse";
import type { UploadErrorResponse, UploadedMedia } from "./uploadTypes";
import type { UploadContext } from "./resolveUploadOwner";

type UploadMediaFileOptions = {
  endpoint?: "/api/upload" | "/api/upload/wizard" | string;
  wizardSessionId?: string;
  draftEntityId?: string;
  draftEntityType?: string;
  /**
   * Admin/moderator-only: attribute the upload to another user's media
   * library. The server only honors this alongside a matching
   * `uploadContext` — sending one without the other is always rejected.
   */
  ownerUserId?: string;
  uploadContext?: UploadContext;
  /** Persisted server-side context. Labels/slugs are deliberately never accepted from the client. */
  contextEntityId?: string;
  /** Poster/cover uploads: ask the server to drop flat padding around the image. */
  trimFlatBorders?: boolean;
  onProgress?: never;
};

export async function uploadMediaFile(
  file: File,
  options?: UploadMediaFileOptions,
): Promise<UploadedMedia> {
  const endpoint = options?.endpoint ?? (options?.wizardSessionId ? "/api/upload/wizard" : "/api/upload");
  // Transport boundary: every browser upload is normalized here, even when a
  // caller bypasses the higher-level image hooks. The hooks may convert HEIC
  // earlier when they need to compress/preview it, but raw HEIC must never
  // reach the server because the deployed sharp build has no HEVC decoder.
  const fileToUpload = await convertHeicFileToJpegIfNeeded(file);
  const formData = new FormData();
  formData.append("file", fileToUpload);

  if (options?.wizardSessionId) {
    formData.append("wizardSessionId", options.wizardSessionId);
  }
  if (options?.draftEntityId) {
    formData.append("draftEntityId", options.draftEntityId);
  }
  if (options?.draftEntityType) {
    formData.append("draftEntityType", options.draftEntityType);
  }
  if (options?.ownerUserId) {
    formData.append("ownerUserId", options.ownerUserId);
  }
  if (options?.uploadContext) {
    formData.append("uploadContext", options.uploadContext);
  }
  if (options?.contextEntityId) {
    formData.append("contextEntityId", options.contextEntityId);
  }
  if (options?.trimFlatBorders) {
    formData.append("trimFlatBorders", "1");
  }

  const response = await fetch(endpoint, {
    method: "POST",
    body: formData,
    credentials: "include",
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errorPayload = payload as UploadErrorResponse | null;
    throw new Error(
      errorPayload?.message ||
        errorPayload?.error ||
        `Upload failed: HTTP ${response.status} ${response.statusText}`,
    );
  }

  return normalizeUploadResponse(payload);
}
